/**
 * Mission controller for Level 5, RECOVERY (geometry in world/recovery/recoveryLevel.js, plan in
 * world/recovery/layout.js, radio script in recoveryLines.js). Same surface as mission/spine.js. Four beats:
 *   1. The lab: past the lockdown bulkhead through the library (2411), take the Kestrel, break the guard.
 *   2. The cells: the first Recovery troopers follow Holt across the clock. Shifting under them snaps their tether.
 *   3. Decon: shut the steam valve in 2411, throw the interlock in 2650, meet what comes through the lock.
 *   4. The core: start the copy, hear the program log, hold off two waves while the grid goes down, reach the lift.
 * Falling in the core trench is not the end: Holt is back on the last solid floor he stood on, hurt.
 */
import { getControlPrompts } from '../core/input.js';
import {
  CACHES, CONSOLE, CORE, DOORS, FALL_LIMIT, INTERLOCK, ORIGIN_X, RACK, SPAWNS, TRENCH, TRIGGERS, VALVE,
  isRecoveryX, recoveryZoneFor,
} from '../world/recovery/layout.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS } from '../world/recovery/encounters.js';
import { RECOVERY_LINES, RECOVERY_VOICE_IDS } from './recoveryLines.js';

export { RECOVERY_VOICE_IDS };
export const RECOVERY_CHECKPOINT_KEY = 'sh-recovery-checkpoint';

const MISSION_ID = 'recovery';
const ARMOR_GROUP = 'l5-armor';
const OUTRO_ID = 'l5_outro';
const WAKE_FADE_SECONDS = 1.1;
const END_FADE_SECONDS = 1.8;
const SLAM_LEAD = 3.35; // the hit in sfx-bulkhead-slam.mp3 is 3.6 s in, so it starts part way
const CACHE_RADIUS = 1.9;
const USE_BUFFER_SECONDS = 0.2; // like the shift's: a press just out of reach or mid shift still counts

// The first crossing, taught in play.
const TIP_DELAY = 3.2; // from the first arrival to the tip on snapping a tether: Okafor and the shooting come first
const TIP_SECONDS = 7;
const DRY_SECONDS = 4; // this long with an empty gun in hand in a fight, and the used lockers open again

// Falling in the trench.
export const FALL_DAMAGE = 35;
const DIP_FADE_SECONDS = 0.7;
const FOOTING_SECONDS = 0.2; // how often the last solid floor is noted
const FOOTING_REACH = 0.8; // floor needed this far out on every side

/** Pacing, in seconds unless it says otherwise. */
export const RECOVERY_PACING = Object.freeze({
  airlock: 2.2, // the airlock lets Holt out
  guardDoor: 4, // from the pickup to the arms door
  cellsMin: 9, // the second cells wave: not before this, then at `cellsAlive` men left or after `cellsMax`
  cellsMax: 60,
  cellsAlive: 2,
  lock: 2.6, // from the interlock to the lock door
  filesMax: 45, // the quiet beat never lasts longer than this
  holdLead: 5, // from the copy running to the service locks blowing
  copy: 72, // the rest of the copy, while Holt is in the core
  blackoutMin: 12, // the grid goes at `blackoutAlive` men left, or after `blackoutMax`
  blackoutMax: 38,
  blackoutAlive: 3,
  blackoutSettle: 2.5, // pitch dark for this long, then the emergency strips
  darkWave: 4.5, // from the blackout to the second hold wave
  escape: 1.5, // the last squad
  liftDoor: 2.5,
});
const P = RECOVERY_PACING;
/** How much of the archive is over by the time the log has played. */
export const COPY_AT_HOLD = 0.12;
const FILES_COPY_SECONDS = 24;
export const BLACKOUT_FULL = 1;
export const BLACKOUT_EMERGENCY = 0.85;

const step = (id, label, sectionId, sectionTitle) => Object.freeze({ id, label, sectionId, sectionTitle });
export const RECOVERY_STEPS = Object.freeze([
  step('lab_arrive', 'get past the lockdown bulkhead', 'l5-lab', 'The Lab'),
  step('lab_arm', 'take the Kestrel', 'l5-lab', 'The Lab'),
  step('lab_guards', 'break the guard', 'l5-lab', 'The Lab'),
  step('cells_fight', 'clear the specimen hall', 'l5-cells', 'Specimen Hall'),
  step('decon_valve', 'shut the steam valve', 'l5-decon', 'Decontamination'),
  step('decon_interlock', 'throw the interlock', 'l5-decon', 'Decontamination'),
  step('decon_ambush', 'beat the ambush', 'l5-decon', 'Decontamination'),
  step('core_fight', 'clear the core', 'l5-core', 'Longcase Core'),
  step('core_files', 'start the copy', 'l5-core', 'Longcase Core'),
  step('core_hold', 'hold the core', 'l5-core', 'Longcase Core'),
  step('core_escape', 'get to the lift', 'l5-core', 'Longcase Core'),
]);
const LAST = RECOVERY_STEPS.length - 1;
const indexOf = (id) => RECOVERY_STEPS.findIndex((s) => s.id === id);
const AT = Object.freeze(Object.fromEntries(RECOVERY_STEPS.map((s, i) => [s.id, i])));
const ALIASES = Object.freeze({
  'l5-lab': 'lab_arrive', lab: 'lab_arrive', arm: 'lab_arm', guards: 'lab_guards', 'l5-cells': 'cells_fight', cells: 'cells_fight',
  'l5-decon': 'decon_valve', decon: 'decon_valve', valve: 'decon_valve', interlock: 'decon_interlock', ambush: 'decon_ambush',
  'l5-core': 'core_fight', core: 'core_fight', files: 'core_files', hold: 'core_hold', escape: 'core_escape', lift: 'core_escape', end: 'core_escape',
});

/** Where each step starts when it is loaded instead of walked into, and in which era. Every step saves. */
export const STEP_START = Object.freeze({
  lab_arrive: [SPAWNS.airlock, 1],
  lab_arm: [SPAWNS.arms, 1],
  lab_guards: [SPAWNS.armsRack, 1],
  cells_fight: [SPAWNS.cellsDoor, 1],
  decon_valve: [SPAWNS.decon, 1],
  decon_interlock: [SPAWNS.decon, 1],
  decon_ambush: [SPAWNS.lock, 1],
  core_fight: [SPAWNS.coreDoor, 1],
  core_files: [SPAWNS.console, 1],
  core_hold: [SPAWNS.coreHold, 1],
  core_escape: [SPAWNS.coreHold, 1],
});

/** On entering a step: a banner, and radio lines as [id, delay]. */
const CALLOUTS = Object.freeze({
  lab_arrive: { banner: ['RECOVERY', 'TIER MINUS SIX, UNDER DIG NINE'], radio: ['l5_wren_intro', 0.7] },
  lab_arm: { banner: ['ARMS CAGE', 'THEY LEFT ONE ON THE RACK'] },
  lab_guards: { radio: ['l5_wren_kestrel', 0.5] },
  cells_fight: { banner: ['GUARD DOWN', 'THE SPECIMEN HALL IS OPEN'] },
  decon_valve: { banner: ['HALL CLEAR', 'DECONTAMINATION AHEAD'], radio: ['l5_brandt_steam', 0.6] },
  decon_interlock: { banner: ['STEAM IS OFF', 'THE SOUTH LANE IS OPEN IN 2650'] },
  decon_ambush: { banner: ['INTERLOCK THROWN', 'WATCH THE LOCK'], radio: ['l5_brandt_lock', 0.4] },
  core_fight: { banner: ['LOCK CLEAR', 'THE CORE IS OPEN'] },
  core_files: { banner: ['CORE CLEAR', 'START THE COPY AT THE CONSOLE'], radio: ['l5_sato_core', 0.6] },
  core_hold: { banner: ['COPY RUNNING', 'STAY IN THE CORE'], radio: ['l5_garrick_hold', 0.6] },
  core_escape: { banner: ['COPY COMPLETE', 'FOLLOW THE STRIPS TO THE LIFT'], radio: ['l5_okafor_lift', 0.8] },
});

/** How hard the lockdown lamps beat in each step. */
const ALARM = Object.freeze({ lab_arrive: 0.15, lab_arm: 0.15, lab_guards: 0.7, core_files: 0.3, core_hold: 1, core_escape: 1 });
const ALARM_DEFAULT = 0.55;
const ALARM_IDLE = 0.35;
const DOOR_SLAMS = Object.freeze({
  airlock: { volume: 0.45, shake: 0.2 }, cells: { volume: 0.55, shake: 0.3 }, decon: { volume: 0.55, shake: 0.3 },
  lock: { volume: 1, shake: 0.6 }, serviceN: { volume: 1, shake: 0.7 }, serviceS: { shake: 0.4, sound: false }, lift: { volume: 0.5, shake: 0.2 },
});

/** About how long a radio line takes to say: the next one waits for it. */
export const lineSeconds = (id) => (RECOVERY_LINES[id]?.text.length ?? 0) / 14 + 0.8;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const year = (era) => (era === 0 ? '2411' : '2650');
const at = (x, z) => [ORIGIN_X + x, z];
const cloneSpawn = (sp) => ({ x: Number(sp.x) || 0, y: Number(sp.y) || 0, z: Number(sp.z) || 0, yaw: Number(sp.yaw) || 0, pitch: Number(sp.pitch) || 0 });

export function createRecoveryMission({
  level,
  player,
  cameraRig,
  weapon,
  enemies,
  pickups = null,
  shift,
  hud,
  lighting,
  post,
  time,
  audio,
  events,
  input,
  applyTimeline,
  getTimeline,
  getCollision,
  onComplete = null,
  cutscenes = null,
  recoveryFx = null,
}) {
  // Registered once, dormant until the mission runs, so nothing is built or compiled mid level.
  for (const id of ALL_GROUPS) enemies?.spawnGroup(id, ENEMY_SPECS[id] ?? [], { active: false });
  pickups?.addGroup(ARMOR_GROUP, level.armorSpecs, { active: false });

  let active = false;
  let stepIndex = 0;
  let stepTime = 0;
  let clock = 0;
  let lastCheckpoint = null;
  let lastDevice = '';
  let wakeFade = 0;
  let dipFade = 0; // black for a moment after a fall
  let endFade = 0;
  let ending = false;
  let endShown = false;
  let outroPlaying = false; // the ending cutscene has the level's set pieces
  let wave = 0; // enemy waves out in this step
  let waveAt = 0; // stepTime the last one came
  let entered = false; // Holt has gone into the room this step is about
  let coreShut = false; // the core door has closed behind Holt
  let filesAge = -1; // seconds since the console was used, -1 before
  let copy = 0;
  let copyShown = -1;
  let blackout = 0;
  let blackoutAge = -1; // seconds since the grid went, -1 before
  let breachOn = false;
  let crossings = 0;
  let snaps = 0;
  let followTaught = false; // a trooper has come through and Holt has been told what that was
  let nudged = false; // the one look toward the first arrival point has been spent
  let tipIn = -1; // seconds to the tip on snapping a tether, -1 when none is due
  let tipShown = false;
  let dryFor = 0; // seconds in a fight with an empty gun in hand
  let nudge = null; // a short turn of the head toward something: { x, z, left }
  let usePrompt = '';
  let useBuffer = 0; // seconds a USE press is still good for
  let footing = null; // the last solid floor Holt stood on: { x, y, z, timeline }
  let footingIn = 0;
  let falls = 0;
  let queue = []; // radio lines waiting their turn: { at, id, step }
  let barks = []; // text only ASF chatter: { at, text }
  let voiceFree = 0; // clock time the line on the air ends
  const spoken = new Set(); // voices play once per run; a respawn only repeats the text
  const cachesUsed = {};
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0 };
  const consolePos = level.consolePos ?? { x: CONSOLE.x, y: CONSOLE.y + 1.2, z: CONSOLE.z };

  const currentStep = () => RECOVERY_STEPS[stepIndex];
  const timelineNow = () => (getTimeline ? getTimeline() : 1);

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
  /** The soldiers each step is about. */
  const STEP_GROUPS = {
    lab_guards: [GROUPS.guards],
    cells_fight: [GROUPS.cellsA, GROUPS.cellsB],
    decon_ambush: [GROUPS.ambush],
    core_fight: [GROUPS.coreA],
    core_hold: [GROUPS.coreB, GROUPS.coreC],
    core_escape: [GROUPS.escape],
  };
  const stepGroups = () => STEP_GROUPS[currentStep().id] ?? [];

  // --- HUD ------------------------------------------------------------------------------------------
  const relX = () => player.pos.x - ORIGIN_X;
  /** Says what to do in this era, or to shift for it. */
  const inEra = ([era, text]) => (timelineNow() === era ? text : shiftLine(era, text));
  /** The core trench is only there in 2650: nobody is told to shift while he stands over it. */
  const overTrench = () => {
    const { x, z } = player.pos;
    return timelineNow() === 0 && x > TRENCH.minX - 0.6 && x < TRENCH.maxX + 0.6 && Math.abs(z) < TRENCH.halfZ + 0.6;
  };
  const shiftLine = (era, text) => (era === 1 && overTrench() ? 'The trench is right below you in 2650. Step clear of it, then shift.' : `Shift to ${year(era)}. ${text}`);
  const inCore = () => player.pos.x > CORE.minX && player.pos.x < CORE.maxX && Math.abs(player.pos.z) < CORE.halfZ + 0.4;

  /** A fight: who is left and where, and which way to shift when this era is empty. */
  function clearLine(text) {
    const tl = timelineNow();
    const here = countAlive(stepGroups(), tl);
    const there = countAlive(stepGroups(), 1 - tl);
    if (here === 0 && there > 0) return shiftLine(1 - tl, `${there} of them left there.`);
    const [then, now] = tl === 0 ? [here, there] : [there, here];
    return `${text} ASF: ${then} in 2411, ${now} in 2650.`;
  }
  /** The last man or two standing, so nobody has to be hunted for in the dark. */
  function stragglerPoint() {
    const left = aliveIn(stepGroups());
    if (left.length === 0 || left.length > 2) return null;
    const tl = timelineNow();
    const far = (e) => Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) + (e.timeline === tl ? 0 : 1000);
    const near = left.filter((e) => e.pos).sort((a, b) => far(a) - far(b))[0];
    return near ? [near.pos.x, near.pos.z] : null;
  }

  /** Decon, leg by leg: { era, text, to } on the way to the valve or, once that is shut, the interlock. */
  function deconLeg(toValve) {
    const x = relX();
    const { z } = player.pos;
    if (x < 74.6) return { era: x < 26.9 ? 1 : null, text: 'Go through to decontamination.', to: at(76.2, 0) };
    // Past the vault wall: in 2650 that is the far side of the lock.
    if (x > 96) return { era: 0, text: 'Go back to the vault wall.', to: at(95.3, 0) };
    if (x > 94.4 && timelineNow() === 0) return { era: 1, text: 'Go back to the steam lanes.', to: at(92.8, 0) };
    // West of the bulkhead (2650) and the crate stack (2411).
    if (x < 83.4 && !(timelineNow() === 0 && x > 82.6 && z > 0.5)) {
      if (x > 78.4 && z < 0) return { era: 1, text: 'The north lane is shut. Take the south lane.', to: at(77.6, 3) };
      return { era: 1, text: toValve ? 'Take the south lane up to the steam.' : 'Take the south lane, the steam is off.', to: toValve ? at(86.9, 7.2) : at(92.8, 1.6) };
    }
    const south = z > 0.5;
    if (toValve) {
      return south && x < 93.6
        ? { era: 0, text: 'Turn the steam valve on the south wall.', to: [VALVE.x, VALVE.z] }
        : { era: 1, text: 'Go round the end of the wall to the south lane.', to: at(92.8, 2.4) };
    }
    return { era: 1, text: 'Throw the interlock in the north lane.', to: south && x < 91.4 ? at(92.8, 0) : [INTERLOCK.x, INTERLOCK.z] };
  }
  const legLine = (leg) => (leg.era === null ? leg.text : inEra([leg.era, leg.text]));

  function getObjectiveLine() {
    if (!active) return '';
    const x = relX();
    switch (currentStep().id) {
      case 'lab_arrive':
        if (!airlockOpen()) return 'Wait for the airlock.';
        return x < 18.3 ? inEra([0, 'The lab is sealed in 2650. Go through the library.']) : 'Go on to the arms cage.';
      case 'lab_arm':
        return inEra([1, 'Take the Kestrel from the arms rack.']);
      case 'lab_guards':
        return wave === 0 ? inEra([1, 'The arms door is cycling. Get ready.']) : clearLine('Break the guard.');
      case 'cells_fight':
        if (entered) return clearLine('Clear the specimen hall.');
        return x < 26.9 ? inEra([1, 'Go through to the specimen hall.']) : 'Go through to the specimen hall.';
      case 'decon_valve':
        return legLine(deconLeg(true));
      case 'decon_interlock':
        return legLine(deconLeg(false));
      case 'decon_ambush':
        return wave === 0 ? 'The lock is cycling. Find cover.' : clearLine('Beat the ambush.');
      case 'core_fight':
        if (entered) return clearLine('Clear the core.');
        return x < 96.6 ? inEra([1, 'Go through the lock to the core.']) : 'Go through to the core.';
      case 'core_files':
        if (filesAge >= 0) return 'The copy is running. Listen to the log.';
        return inEra([1, 'Start the copy at the console.']);
      case 'core_hold': {
        if (copy >= 1) return clearLine('The copy is done. Clear the core.');
        const done = `${Math.floor(copy * 100)} percent`;
        return inCore() ? `Hold the core while the archive copies, ${done}.` : `The copy has stopped at ${done}. Get back to the core.`;
      }
      case 'core_escape':
        return inEra([1, x < 128.6 ? 'Follow the emergency strips round the vessel to the lift.' : 'Get into the lift.']);
      default:
        return '';
    }
  }

  function getWaypoint() {
    const x = relX();
    switch (currentStep().id) {
      case 'lab_arrive':
        return x < 8.6 ? at(9.4, 0) : at(19.6, 0);
      case 'lab_arm':
        return [RACK.x, RACK.z];
      case 'lab_guards':
        return wave === 0 ? at(26.6, 0) : (stragglerPoint() ?? at(28.6, 0));
      case 'cells_fight':
        return entered ? stragglerPoint() : at(36.8, 0);
      case 'decon_valve':
        return deconLeg(true).to;
      case 'decon_interlock':
        return deconLeg(false).to;
      case 'decon_ambush':
        return wave === 0 ? at(96.3, 0) : stragglerPoint();
      case 'core_fight':
        if (entered) return stragglerPoint();
        return x < 96.6 ? at(96.8, 0) : at(106.8, 0);
      case 'core_files':
        return [CONSOLE.x, CONSOLE.z];
      case 'core_hold':
        return inCore() && copy >= 1 ? stragglerPoint() : [CONSOLE.x, CONSOLE.z];
      case 'core_escape': {
        // Round the open trench in 2650, by whichever side he is on.
        const side = player.pos.z < 0 ? -7 : 7;
        if (timelineNow() === 1 && player.pos.x < TRENCH.maxX) return player.pos.x < TRENCH.minX + 2.5 ? at(121, side) : at(129.2, side);
        return overTrench() ? at(131, 0) : at(143, 0); // straight across in 2411
      }
      default:
        return null;
    }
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
    hud.setWaypoint?.(wp ? wp[0] : NaN, wp ? wp[1] : NaN); // follows the way leg by leg
    const line = ending ? '' : getObjectiveLine();
    if (!force && line === shownObjective) return;
    shownObjective = line;
    hud.setMissionActive(true);
    hud.setObjective(line, { kicker: currentStep().sectionTitle.toUpperCase(), visible: Boolean(line) });
    hud.setProgress?.(stepIndex / LAST, 'RECOVERY');
  }

  // --- Radio ------------------------------------------------------------------------------------------
  /** Puts a line of the script on the air once the one before it is over. `first` goes ahead of the queue. */
  function say(id, delay = 0, { first = false } = {}) {
    if (!RECOVERY_LINES[id] || queue.some((l) => l.id === id)) return;
    queue[first ? 'unshift' : 'push']({ at: clock + delay, id, step: stepIndex });
  }
  /** Text only: ASF chatter Holt picks up. */
  const bark = (text, delay = 0) => barks.push({ at: clock + delay, text });

  function updateRadio() {
    if (barks.some((b) => clock >= b.at)) {
      const due = barks.filter((b) => clock >= b.at);
      barks = barks.filter((b) => clock < b.at);
      for (const b of due) hud?.radio?.('ASF', b.text);
    }
    if (clock < voiceFree) return;
    const next = queue.find((l) => clock >= l.at);
    if (!next) return;
    queue = queue.filter((l) => l !== next);
    const { speaker, text } = RECOVERY_LINES[next.id];
    const seconds = lineSeconds(next.id);
    const again = spoken.has(next.id);
    voiceFree = clock + (again ? Math.min(4, seconds) : seconds);
    hud?.radio?.(speaker, text, Math.max(7, seconds + 1));
    if (again) return;
    spoken.add(next.id);
    // The log comes out of the console's own speaker.
    audio?.playVoice?.(next.id, next.id === 'l5_log_transit' ? { at: consolePos } : undefined);
  }
  const radioQuiet = () => queue.length === 0 && clock >= voiceFree;

  function showCallout(stepId) {
    const c = CALLOUTS[stepId];
    if (c?.banner) hud?.banner?.(c.banner[0], c.banner[1]);
    if (c?.radio) say(...c.radio);
  }

  // --- Doors ------------------------------------------------------------------------------------------
  const airlockOpen = () => stepIndex > AT.lab_arrive || stepTime >= P.airlock;
  /** Which doors stand open right now. All of it follows from the step, so a load and a played run agree. */
  function wantedDoors() {
    const i = stepIndex;
    const from = (id, waves = 0) => i > AT[id] || (i === AT[id] && wave >= waves);
    const service = from('core_hold', 1);
    return {
      airlock: airlockOpen(),
      arms: from('lab_guards', 1),
      cells: from('cells_fight'),
      decon: from('cells_fight', 2), // the second wave comes through it
      lock: from('decon_ambush', 1),
      core: i >= AT.core_fight && !coreShut,
      serviceN: service,
      serviceS: service,
      lift: i === AT.core_escape && stepTime >= P.liftDoor && !ending,
    };
  }
  function syncDoors(immediate = false) {
    for (const [id, open] of Object.entries(wantedDoors())) {
      if (immediate) level.setDoorOpen(id, open, { immediate });
      else if (level.isDoorOpen(id) !== open) slamDoor(id, open, DOOR_SLAMS[id]);
    }
  }

  /** A door goes: the sample's hit lands with it, plus a shake that fades with distance. */
  function slamDoor(id, open, { volume = 0.8, shake = 0.4, sound = true } = {}) {
    level.setDoorOpen(id, open);
    const def = DOORS[id];
    const pos = { x: def.x, y: def.y + 1.7, z: def.z };
    if (sound && !audio?.playSting?.('bulkheadSlam', { at: pos, volume, offset: SLAM_LEAD })) audio?.playDoorWarning?.(pos);
    const near = shake * Math.max(0.25, 1 - Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z) / 40);
    cameraRig?.addShakeTrauma?.(near);
    cameraRig?.addShove?.(pos, player, near * 0.7);
    buzz(near);
  }
  function buzz(k) {
    if (input?.activeDevice === 'touch') input.vibrate?.(Math.round(16 + 24 * k));
    else if (input?.activeDevice === 'gamepad') input.rumble?.(0.6 * k + 0.1, 0.4 * k, 160);
  }

  /** The core door closes once Holt is well inside, and opens again should he ever end up on the wrong side of it. */
  function updateCoreDoor() {
    if (stepIndex < AT.core_fight) return;
    if (!coreShut && player.pos.x >= TRIGGERS.core.minX) coreShut = true;
    else if (coreShut && player.pos.x < CORE.minX - 0.7) coreShut = false;
  }

  // --- The level's set pieces -------------------------------------------------------------------------
  function setBlackout(k, immediate = false) {
    blackout = k;
    level.setBlackout?.(k, { immediate });
    lighting?.setBlackout?.(k, { immediate });
    recoveryFx?.setBlackout?.(k);
  }
  function setCopy(k) {
    copy = Math.max(0, Math.min(1, k));
    const shown = Math.round(copy * 100) / 100; // the screens only need whole percents
    if (shown === copyShown) return;
    copyShown = shown;
    level.setCopyProgress?.(shown);
  }

  /** Steam, valve, interlock, carbine, copy and lamps as a step starts with them. */
  function applySetPieces(immediate) {
    const i = stepIndex;
    level.setValve(i > AT.decon_valve, { immediate });
    level.setCurtain(i <= AT.decon_valve, { immediate });
    level.setInterlock(i > AT.decon_interlock, { immediate });
    level.setCarbineTaken(i > AT.lab_arm);
    level.setAlarm(ALARM[currentStep().id] ?? ALARM_DEFAULT, { immediate });
    if (immediate) level.setBreach(0, { immediate });
    if (immediate) copyShown = -1;
    setCopy(i < AT.core_hold ? 0 : i === AT.core_hold ? COPY_AT_HOLD : 1);
    setBlackout(i === AT.core_escape ? BLACKOUT_EMERGENCY : 0, immediate);
  }

  // --- The Kestrel ------------------------------------------------------------------------------------
  /** Loaded past the rack, Holt already carries it. Before it, the rack is full and the slot is empty. */
  function syncCarbine(owned) {
    if (owned) weapon?.unlock?.('arc', { equip: false });
    else weapon?.lock?.('arc');
  }

  const inReach = (s) => Math.hypot(player.pos.x - s.x, player.pos.z - s.z) <= s.reach && Math.abs(player.pos.y - s.y) < 1.2;

  function updateRack(tl) {
    if (tl !== RACK.timeline || !inReach(RACK)) return;
    level.setCarbineTaken(true);
    weapon?.unlock?.('arc', { equip: true });
    if (audio?.playArcPickup) audio.playArcPickup();
    else audio?.playWeaponPickup?.();
    events?.emit('pickup', { id: RACK.id, kind: 'weapon', weapon: 'arc', amount: 1, timeline: tl });
    const how = { kbm: '6 or the wheel swaps to it.', gamepad: 'LB or the D-pad swaps to it.', touch: 'SWAP cycles to it.' }[input?.activeDevice] ?? '';
    hud?.hint?.(`Kestrel: the arc jumps from one man to the next. ${how}`, 5);
    advanceStep();
  }

  // --- Steps --------------------------------------------------------------------------------------------
  function releaseGroup(id, { alert = true } = {}) {
    if (id) enemies?.activateGroup(id, { alertPlayer: alert, resetBeforeActivate: true });
  }
  function dropGroups(ids) {
    for (const id of ids) if (id) enemies?.deactivateGroup(id);
  }
  function alertGroup(id) {
    for (const e of aliveIn([id])) if (e.state === 'IDLE') e.alertToward?.(player.pos);
  }
  function nextWave(groupId) {
    wave += 1;
    waveAt = stepTime;
    releaseGroup(groupId);
    armFirst();
  }

  /** Enemy groups for a step. `rebuild` is a load or respawn: everything not of this step is cleared. */
  function applyEnemies(stepId, rebuild) {
    const i = AT[stepId];
    if (rebuild) dropGroups(ALL_GROUPS);
    // Bodies stay until Holt has left them behind.
    else if (i === AT.decon_valve) dropGroups([GROUPS.guards]);
    else if (i === AT.decon_ambush) dropGroups(STEP_GROUPS.cells_fight);
    else if (i === AT.core_files) dropGroups([GROUPS.ambush]);
    else if (i === AT.core_hold) dropGroups([GROUPS.coreA]);
    if (stepId === 'cells_fight' || stepId === 'core_fight') {
      wave = 1;
      releaseGroup(stepId === 'cells_fight' ? GROUPS.cellsA : GROUPS.coreA, { alert: false }); // at their posts until Holt comes in
    }
  }

  function enterStep(nextIndex, { load = false, fromCheckpoint = false } = {}) {
    stepIndex = Math.max(0, Math.min(LAST, nextIndex));
    const { id } = currentStep();
    const rebuild = load || fromCheckpoint;
    stepTime = 0;
    useBuffer = 0;
    ending = false;
    endShown = false;
    endFade = 0;
    wave = 0;
    waveAt = 0;
    entered = false;
    filesAge = -1;
    blackoutAge = -1;
    breachOn = false;
    if (rebuild) {
      queue = [];
      barks = [];
      voiceFree = clock;
      dipFade = 0;
      nudge = null;
      tipIn = -1; // the next crossing sets it again
      dryFor = 0;
      coreShut = stepIndex > AT.core_fight;
      const [spawn, timeline] = STEP_START[id];
      const sp = fromCheckpoint && lastCheckpoint ? lastCheckpoint.spawn : spawn;
      const tl = fromCheckpoint && lastCheckpoint ? lastCheckpoint.timeline : timeline;
      // Doors first, so the teleport lands in the finished collision world.
      syncDoors(true);
      syncCarbine(stepIndex > AT.lab_arm);
      applyTimeline(tl, { renderNow: false });
      placePlayer(sp);
      footing = { x: sp.x, y: sp.y, z: sp.z, timeline: tl };
      resetSupplies();
    } else {
      queue = queue.filter((l) => l.step >= stepIndex - 1); // a fast Holt has outrun the older advice
    }
    applySetPieces(rebuild); // after the lighting zone is set: a blackout belongs to this level's zones
    applyEnemies(id, rebuild);
    if (!rebuild) syncDoors();

    if (!fromCheckpoint) checkpoint();
    if (id === 'lab_arrive') wakeFade = 1;
    showCallout(id);
    syncHudObjective();
    hud?.sync();
    return getState();
  }

  const advanceStep = () => enterStep(stepIndex + 1);

  function placePlayer(sp) {
    player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
    cameraRig?.snap?.(player);
    lighting?.setZone?.(recoveryZoneFor(player.pos.x));
    lighting?.invalidateShadows?.();
  }

  function resetSupplies() {
    for (const c of CACHES) {
      cachesUsed[c.id] = false;
      level.setCacheUsed(c.id, false);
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
      level.setCacheUsed(c.id, true);
      audio?.playAmmoPickup?.();
      events?.emit('pickup', { id: `cache-${c.id}`, kind: 'ammo', smg: added, pistol: 0, restock: true, amount: added, timeline: tl });
      hud?.hint?.(hurt ? 'Supply locker: ammunition and first aid.' : 'Supply locker: ammunition topped up.', 2.6);
      hud?.sync();
      return;
    }
  }

  /** An empty gun with men still standing: the used lockers open again, so a fight can never run out of rounds. */
  function updateDry(dt) {
    const dry = weapon?.ammo === 0 && weapon.reserve === 0 && countAlive(stepGroups()) > 0;
    dryFor = dry ? dryFor + dt : 0;
    if (dryFor < DRY_SECONDS || !CACHES.some((c) => cachesUsed[c.id])) return;
    dryFor = 0;
    for (const c of CACHES) {
      cachesUsed[c.id] = false;
      level.setCacheUsed(c.id, false);
    }
    hud?.hint?.('The supply lockers are open again.', 4);
  }

  // --- Things with a USE prompt --------------------------------------------------------------------------
  /** Per step: `held` is a thing that does not work yet, with the reason. */
  const USABLES = {
    decon_valve: [
      { spec: VALVE, text: 'to turn the steam valve', wrongEra: 'Rusted open in 2650. Shift to 2411.', act: turnValve },
      { spec: INTERLOCK, held: 'The steam holds the interlock. Shut the valve in 2411 first.' },
    ],
    decon_interlock: [{ spec: INTERLOCK, text: 'to throw the interlock', wrongEra: 'No power to the lock in 2411. Shift to 2650.', act: throwInterlock }],
    core_files: [{ spec: CONSOLE, text: 'to start the copy', wrongEra: 'There is no console in 2411. Shift to 2650.', act: startCopy }],
  };

  function setUsePrompt(text, available) {
    if (text === usePrompt) return;
    usePrompt = text;
    input?.setUseAvailable?.(available);
    if (text) hud?.hint?.(text, Infinity);
    else hud?.clearHint?.();
  }

  function updateUse(tl) {
    const target = filesAge < 0 ? USABLES[currentStep().id]?.find((u) => inReach(u.spec)) : null;
    if (!target) {
      setUsePrompt('', false);
      return;
    }
    if (target.held || tl !== target.spec.timeline) {
      useBuffer = 0; // answered here; it must not go off after a shift
      setUsePrompt(target.held ?? target.wrongEra, false);
      return;
    }
    setUsePrompt(`${getControlPrompts(input ? input.activeDevice : 'kbm').hints.use} ${target.text}`, true);
    if (useBuffer <= 0) return;
    useBuffer = 0;
    setUsePrompt('', false);
    target.act();
  }

  /** 2411: somebody still oiled it. By 2650 the curtain has been dead for 239 years. */
  function turnValve() {
    audio?.playInterlock?.({ x: VALVE.x, y: VALVE.y + 1.2, z: VALVE.z }, { valve: true });
    cameraRig?.addShakeTrauma?.(0.12);
    buzz(0.2);
    advanceStep(); // the next step has the valve shut and no curtain
  }

  function throwInterlock() {
    const pos = { x: INTERLOCK.x, y: INTERLOCK.y + 1.3, z: INTERLOCK.z };
    audio?.playInterlock?.(pos);
    recoveryFx?.burst?.('sparks', pos);
    cameraRig?.addShakeTrauma?.(0.2);
    buzz(0.4);
    advanceStep();
  }

  /** The archive wakes up, and for once nobody shoots: the log plays, then Sato says what it means. */
  function startCopy() {
    filesAge = 0;
    audio?.playLockoutReadyTick?.();
    setCopy(0.01);
    queue = [];
    say('l5_log_transit', 0.8);
    say('l5_sato_redacted', 1);
    syncHudObjective();
  }

  // --- Tethers --------------------------------------------------------------------------------------------
  /** Turns Holt's head toward something for a moment. Any look, shot or aim of the player's own ends it. */
  function nudgeLook(pos) {
    if (pos && player.setLook && !player.ads) nudge = { x: pos.x, z: pos.z, left: 0.45 };
  }
  function updateNudge(dt, cmd) {
    if (!nudge) return;
    const looking = cmd && (Math.abs(cmd.lookX || 0) + Math.abs(cmd.lookY || 0) + Math.abs(cmd.padX || 0) + Math.abs(cmd.padY || 0) > 5e-4 || cmd.fire);
    const off = wrapAngle(Math.atan2(player.pos.x - nudge.x, player.pos.z - nudge.z) - player.yaw);
    nudge.left -= dt;
    if (looking || player.ads || nudge.left <= 0 || Math.abs(off) < 0.12) {
      nudge = null;
      return;
    }
    player.setLook(player.yaw + Math.sign(off) * Math.min(Math.abs(off) * 5, 3.2) * Math.min(dt, 0.1));
  }

  /** Until one has come through, every fight waits with the slowed crossing. */
  function armFirst() {
    if (!followTaught && stepIndex >= AT.cells_fight) enemies?.armFirstCrossing?.();
  }
  /** One look toward the first arrival point per run, at the telegraph so there is still time to act on it. */
  function nudgeOnce(pos) {
    if (nudged || !pos) return;
    nudged = true;
    nudgeLook(pos);
  }
  function onTetherTelegraph(ev) {
    if (active && !ending && !followTaught) nudgeOnce(ev?.pos);
  }
  function onTetherArrive(ev) {
    if (!active || ending) return;
    crossings += 1;
    recoveryFx?.burst?.('glitch', ev?.pos);
    if (!tipShown && snaps === 0 && tipIn < 0) tipIn = TIP_DELAY;
    if (followTaught) return;
    followTaught = true;
    say('l5_okafor_followed', 0.2, { first: true });
    hud?.banner?.('THEY CAN FOLLOW YOU', 'NEITHER YEAR IS SAFE NOW');
    nudgeOnce(ev?.pos);
  }
  function onTetherSnap(ev) {
    if (!active || ending) return;
    snaps += 1;
    recoveryFx?.burst?.('glitch', ev?.pos);
    tipIn = -1; // he has found it out himself
    armFirst(); // the slowed one never came through, so the next is slowed too
    if (snaps > 1) return;
    say('l5_okafor_snap', 0.3);
    hud?.banner?.('TETHER SNAPPED', 'HE IS BACK WHERE HE STARTED, AND REELING');
  }

  /** How to snap a tether, once per run, in the words of the device in Holt's hands. */
  function updateTip(dt) {
    if (tipIn < 0) return;
    tipIn = Math.max(0, tipIn - dt);
    if (tipIn > 0 || usePrompt) return;
    tipIn = -1;
    tipShown = true;
    hud?.hint?.(`${getControlPrompts(input ? input.activeDevice : 'kbm').hints.shift} while one is still coming through. It snaps his tether.`, TIP_SECONDS);
  }

  // --- Falling in the trench ---------------------------------------------------------------------------------
  /** Notes where Holt last stood with floor all round him, in the era he is in. */
  function updateFooting(dt, tl) {
    footingIn -= dt;
    if (footingIn > 0 || !player.grounded) return;
    footingIn = FOOTING_SECONDS;
    const world = getCollision?.();
    const { x, y, z } = player.pos;
    if (!world?.floorAt) return;
    for (const [dx, dz] of [[FOOTING_REACH, 0], [-FOOTING_REACH, 0], [0, FOOTING_REACH], [0, -FOOTING_REACH]]) {
      if (Math.abs(world.floorAt(x + dx, z + dz, y + 0.4, 0.05, 1) - y) > 0.4) return;
    }
    footing = { x, y, z, timeline: tl };
  }

  /** True when Holt went into the trench this tick. A fall he cannot afford kills him like anything else. */
  function updateFall(tl) {
    if (player.pos.y >= FALL_LIMIT) return false;
    falls += 1;
    player.applyDamage?.(FALL_DAMAGE, { sourceId: 'fall', timeline: tl });
    audio?.playPlayerHurt?.(FALL_DAMAGE);
    cameraRig?.addShakeTrauma?.(0.4);
    setUsePrompt('', false);
    if (player.dead) return true;
    const spot = footing ?? { ...STEP_START[currentStep().id][0], timeline: STEP_START[currentStep().id][1] };
    if (spot.timeline !== tl) applyTimeline(spot.timeline, { renderNow: false });
    placePlayer({ x: spot.x, y: spot.y, z: spot.z, yaw: null, pitch: null });
    dipFade = 1;
    hud?.hint?.('Back on the deck. The trench is only there in 2650.', 2.6);
    return true;
  }

  // --- Per step logic --------------------------------------------------------------------------------------
  function updateArrive() {
    // Out of the airlock, in the room they left. Sato has been waiting sixty years to see it.
    if (!entered && relX() > 9.4) {
      entered = true;
      say('l5_sato_lab', 0.4);
    }
    if (player.pos.x >= TRIGGERS.bypass.minX) advanceStep();
  }

  function updateGuards() {
    if (wave === 0) {
      if (stepTime < P.guardDoor) return;
      nextWave(GROUPS.guards);
      hud?.banner?.('CONTACT', 'THE ARMS DOOR IS OPEN');
      say('l5_garrick_tethers', 0.4);
    } else if (countAlive([GROUPS.guards]) === 0) advanceStep();
  }

  function updateCells() {
    if (!entered) {
      if (player.pos.x < TRIGGERS.cells.minX) return;
      entered = true;
      waveAt = stepTime;
      alertGroup(GROUPS.cellsA);
      bark('Movement in the hall. Hold the barricade.', 0.3);
      armFirst();
    }
    const age = stepTime - waveAt;
    if (wave === 1 && age >= P.cellsMin && (countAlive([GROUPS.cellsA]) <= P.cellsAlive || age >= P.cellsMax)) {
      nextWave(GROUPS.cellsB);
      hud?.banner?.('REINFORCEMENTS', 'THROUGH THE DECON DOOR');
      bark('Second section, through decon. Heavy leads.', 0.3);
    }
    if (wave === 2 && countAlive(stepGroups()) === 0) advanceStep();
  }

  function updateAmbush() {
    if (wave === 0) {
      if (stepTime < P.lock) return;
      nextWave(GROUPS.ambush);
      bark('Lock is open. Push him back to the hall.', 0.6);
    } else if (countAlive([GROUPS.ambush]) === 0) advanceStep();
  }

  function updateCoreFight() {
    if (!entered) {
      if (player.pos.x < TRIGGERS.core.minX) return;
      entered = true;
      alertGroup(GROUPS.coreA);
      armFirst();
      bark('He is in the core. Keep him off the archive.', 0.4);
    }
    if (countAlive([GROUPS.coreA]) === 0) advanceStep();
  }

  function updateFiles(dt) {
    if (filesAge < 0) return;
    filesAge += dt;
    setCopy(Math.max(copy, COPY_AT_HOLD * Math.min(1, filesAge / FILES_COPY_SECONDS)));
    if ((filesAge > 2 && radioQuiet()) || filesAge >= P.filesMax) advanceStep();
  }

  /** The grid goes, on every tier at once. */
  function goDark() {
    blackoutAge = 0;
    setBlackout(BLACKOUT_FULL, true);
    if (!audio?.playSting?.('gridDown')) {
      audio?.playInterlock?.(consolePos);
      audio?.playExplosion?.({ x: consolePos.x + 8, y: 8, z: 0 }, { size: 1.2 });
    }
    audio?.duckMusic?.(0.7);
    recoveryFx?.burst?.('sparks', consolePos);
    cameraRig?.addShakeTrauma?.(0.45);
    buzz(0.8);
    hud?.banner?.('BLACKOUT', 'THE GRID IS DOWN ON EVERY TIER');
    say('l5_wren_blackout', 1.4);
    bark('We lost the lights. Hold your lanes.', 0.9);
  }

  function updateHold(dt) {
    if (copy < 1 && inCore()) {
      setCopy(copy + ((1 - COPY_AT_HOLD) / P.copy) * dt);
      if (copy >= 1 && !audio?.playSting?.('copyDone')) audio?.playLockoutReadyTick?.();
    }
    const age = stepTime - waveAt;
    if (wave === 0) {
      if (stepTime < P.holdLead) return;
      nextWave(GROUPS.coreB);
      breachOn = true;
      level.setBreach(1);
      hud?.banner?.('BREACH', 'BOTH SERVICE LOCKS');
      bark('Both service locks. Heavies first.', 0.5);
      return;
    }
    if (breachOn && age > 5) {
      breachOn = false;
      level.setBreach(0);
    }
    if (blackoutAge < 0) {
      if ((age >= P.blackoutMin && countAlive([GROUPS.coreB]) <= P.blackoutAlive) || age >= P.blackoutMax) goDark();
      return;
    }
    blackoutAge += dt;
    if (blackout > BLACKOUT_EMERGENCY && blackoutAge >= P.blackoutSettle) setBlackout(BLACKOUT_EMERGENCY);
    if (wave === 1 && blackoutAge >= P.darkWave) {
      nextWave(GROUPS.coreC);
      hud?.banner?.('SECOND WAVE', 'WATCH FOR THE FLASHES');
    }
    if (wave === 2 && copy >= 1 && countAlive(stepGroups()) === 0) {
      say('l5_sato_copied', 0.3);
      advanceStep();
    }
  }

  function updateEscape(tl) {
    if (wave === 0 && stepTime >= P.escape) {
      nextWave(GROUPS.escape);
      bark('He has the files. Do not let him reach the lift.', 0.3);
    }
    if (tl === 1 && player.pos.x >= TRIGGERS.lift.minX && Math.abs(player.pos.z) <= TRIGGERS.lift.halfZ) startEnding();
  }

  // --- The way out --------------------------------------------------------------------------------------------
  function startEnding() {
    ending = true;
    wakeFade = dipFade = 0; // the mission clock stops for the scene, and a fade would stop with it
    nudge = null;
    setUsePrompt('', false);
    dropGroups(ALL_GROUPS); // nobody shoots at him through the closing door
    if (!playOutro()) syncDoors();
    syncHudObjective();
  }

  /** The lift. False when cutscenes are off: the door then just shuts and the level fades out. */
  function playOutro() {
    if (!cutscenes?.canPlay(OUTRO_ID)) return false;
    queue = [];
    barks = [];
    outroPlaying = true; // before play(), which already runs the scene's first cues
    if (!cutscenes.play(OUTRO_ID, { onEnd: endOutro, onEvent: onOutroEvent })) outroPlaying = false;
    return outroPlaying;
  }

  function onOutroEvent(id) {
    if (id === 'lift_hold') level.setDoorOpen('lift', true, { immediate: true });
    else if (id === 'lights_out') setBlackout(BLACKOUT_FULL, true);
    else if (id === 'emergency') setBlackout(0.8);
    else if (id === 'lift_slam') level.setDoorOpen('lift', false);
  }

  function updateEnding(dt) {
    if (endShown) return;
    endFade = Math.min(1, endFade + dt / END_FADE_SECONDS);
    if (endFade >= 1) showEnd();
  }

  function showEnd() {
    endShown = true;
    onComplete?.({ ...runStats, seconds: Math.round(runStats.seconds) });
  }

  /** Puts back everything the ending cutscene borrowed: the era, the door and the dark. */
  function clearOutroStaging() {
    if (!outroPlaying) return;
    outroPlaying = false;
    if (timelineNow() !== 1) applyTimeline(1, { renderNow: false });
    audio?.setMusicState?.('off', { fade: 1.5 }); // the end card is quiet
    level.setDoorOpen('lift', false, { immediate: true });
    setBlackout(BLACKOUT_EMERGENCY, true);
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
    cutscenes?.cancel();
    clearOutroStaging();
  }

  /** Called every frame a cutscene holds the world still. The lift does not move here, but a level may give it a well. */
  function tickCinematic(dt) {
    if (active && outroPlaying && dt > 0) level.liftShaft?.update?.(dt);
  }

  function tick(dt, cmd = null) {
    if (!active || !player) return;
    lighting?.setZone?.(recoveryZoneFor(player.pos.x));
    if (player.dead) {
      setUsePrompt('', false);
      return;
    }
    // Kept before the early out: a press during the shift's freeze frames has no world time to land in.
    if (cmd?.usePressed) useBuffer = USE_BUFFER_SECONDS;
    if (dt <= 0) return;
    const tl = timelineNow();
    clock += dt;
    stepTime += dt;
    if (!endShown) runStats.seconds += dt;
    if (wakeFade > 0) wakeFade = Math.max(0, wakeFade - dt / WAKE_FADE_SECONDS);
    if (dipFade > 0) dipFade = Math.max(0, dipFade - dt / DIP_FADE_SECONDS);

    if (ending) {
      updateEnding(dt);
      return;
    }
    updateRadio();
    if (updateFall(tl)) return;
    updateFooting(dt, tl);
    updateNudge(dt, cmd);
    updateTip(dt);
    updateDry(dt);
    updateCoreDoor();

    switch (currentStep().id) {
      case 'lab_arrive':
        updateArrive();
        break;
      case 'lab_arm':
        updateRack(tl);
        break;
      case 'lab_guards':
        updateGuards();
        break;
      case 'cells_fight':
        updateCells();
        break;
      case 'decon_ambush':
        updateAmbush();
        break;
      case 'core_fight':
        updateCoreFight();
        break;
      case 'core_files':
        updateFiles(dt);
        break;
      case 'core_hold':
        updateHold(dt);
        break;
      case 'core_escape':
        updateEscape(tl);
        break;
      default: // the valve and the interlock wait for USE
    }
    if (ending) return;

    updateUse(tl);
    useBuffer = Math.max(0, useBuffer - dt);
    syncDoors();
    updateCaches(tl);
    // The objective names the era, the place and the head count, so it follows them.
    const device = input ? input.activeDevice : 'kbm';
    syncHudObjective(device !== lastDevice);
    lastDevice = device;
  }

  // --- Checkpoints ---------------------------------------------------------------------------------------------
  function checkpoint(customSpawn = null) {
    const s = currentStep();
    const [spawn, timeline] = STEP_START[s.id];
    lastCheckpoint = {
      version: 1,
      missionId: MISSION_ID,
      sectionId: s.sectionId,
      stepId: s.id,
      stepIndex,
      checkpointNumber: stepIndex,
      timeline,
      spawn: cloneSpawn(customSpawn ?? spawn),
      savedAt: Date.now(),
    };
    try {
      window.localStorage.setItem(RECOVERY_CHECKPOINT_KEY, JSON.stringify(lastCheckpoint));
    } catch {
      // Storage can be blocked; the checkpoint still works for this page.
    }
    return { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } };
  }

  function readCheckpoint() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(RECOVERY_CHECKPOINT_KEY) || 'null');
      const idx = raw ? indexOf(raw.stepId) : -1;
      if (idx < 0) return null;
      const [spawn, timeline] = STEP_START[raw.stepId];
      return { ...raw, stepIndex: idx, timeline: raw.timeline === 0 || raw.timeline === 1 ? raw.timeline : timeline, spawn: cloneSpawn(isRecoveryX(raw.spawn?.x) ? raw.spawn : spawn) };
    } catch {
      return null;
    }
  }

  function clearCheckpoint() {
    lastCheckpoint = null;
    try {
      window.localStorage.removeItem(RECOVERY_CHECKPOINT_KEY);
    } catch {
      // Ignore storage errors.
    }
    return true;
  }

  // --- Lifecycle -------------------------------------------------------------------------------------------------
  function start({ fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
    dropOutro();
    if (fresh) cutscenes?.reset();
    active = true;
    clock = 0;
    wakeFade = 0;
    falls = 0;
    crossings = 0;
    snaps = 0;
    followTaught = false;
    nudged = false;
    tipShown = false;
    spoken.clear();
    Object.assign(runStats, { seconds: 0, kills: 0, shifts: 0, deaths: 0 });
    enemies?.deactivateGroup('merrow');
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
    queue = [];
    barks = [];
    nudge = null;
    wakeFade = 0;
    dipFade = 0;
    endFade = 0;
    ending = false;
    setUsePrompt('', false);
    dropGroups(ALL_GROUPS);
    pickups?.setGroupActive(ARMOR_GROUP, false);
    pickups?.clearAmmoDrops?.();
    for (const id of Object.keys(DOORS)) level.setDoorOpen(id, false, { immediate: true });
    level.setValve(false, { immediate: true });
    level.setCurtain(true, { immediate: true });
    level.setInterlock(false, { immediate: true });
    level.setCarbineTaken(false);
    level.setAlarm(ALARM_IDLE, { immediate: true });
    level.setBreach(0, { immediate: true });
    copyShown = -1;
    setCopy(0);
    setBlackout(0, true);
    weapon?.lock?.('arc');
    if (restoreSandbox) {
      enemies?.activateGroup('merrow', { alertPlayer: false, resetBeforeActivate: true });
      pickups?.resetGroup('merrow', { active: true });
    }
    syncHudObjective();
    hud?.sync();
    return getState();
  }

  function resolveStep(target) {
    if (Number.isFinite(target)) return Math.max(0, Math.min(LAST, Math.floor(target)));
    const key = String(target ?? '').trim().toLowerCase();
    return indexOf(ALIASES[key] ?? key);
  }

  function skipTo(target, { renderNow = true } = {}) {
    const idx = resolveStep(target);
    if (idx < 0) return { ok: false, reason: `Unknown mission step: ${target}`, state: getState() };
    dropOutro();
    active = true;
    enemies?.deactivateGroup('merrow');
    player.refillArmor();
    enterStep(idx, { load: true });
    if (renderNow) post?.render(1 / 60);
    return { ok: true, state: getState() };
  }

  /** Debug: finishes the current step as if it had been played. On the last one that is the ending. */
  function completeStep({ renderNow = true } = {}) {
    if (!active) return { ok: false, reason: 'Mission is not active', state: getState() };
    const { id } = currentStep();
    if (id === 'core_escape') {
      if (!ending) {
        if (timelineNow() !== 1) applyTimeline(1, { renderNow: false });
        placePlayer({ x: ORIGIN_X + 143, y: 0, z: 0, yaw: -Math.PI / 2, pitch: 0 });
        startEnding();
      }
    } else {
      dropGroups(stepGroups());
      if (id === 'lab_arm') syncCarbine(true);
      advanceStep();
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
    events?.emit('playerRespawned', {
      health: player.health,
      maxHealth: player.maxHealth,
      spawn: { ...cp.spawn },
      timeline: cp.timeline,
      checkpoint: { ...cp, spawn: { ...cp.spawn } },
    });
    enterStep(cp.stepIndex, { fromCheckpoint: true });
    return true;
  }

  const unsubs = [
    shift?.on?.('shift', () => {
      if (active) runStats.shifts += 1;
    }),
    events?.on?.('kill', () => {
      if (active) runStats.kills += 1;
    }),
    events?.on?.('tetherTelegraph', onTetherTelegraph),
    events?.on?.('tetherArrive', onTetherArrive),
    events?.on?.('tetherSnap', onTetherSnap),
  ];

  /** What the music director should do: 'off', 'auto' (by nearby fighting) or 'climax'. */
  function getMusic() {
    const { id } = currentStep();
    if (ending || id === 'lab_arrive' || id === 'lab_arm') return 'off';
    if (id === 'core_files') return filesAge >= 0 ? 'off' : 'auto';
    if ((id === 'core_hold' && wave > 0) || id === 'core_escape') return 'climax';
    return 'auto';
  }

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
      stepTime: Number(stepTime.toFixed(2)),
      wave,
      entered,
      crossings,
      snaps,
      copy: Number(copy.toFixed(3)),
      copying: filesAge >= 0 || (s.id === 'core_hold' && copy < 1 && inCore()),
      blackout: Number(blackout.toFixed(3)),
      falls,
      remaining: countAlive(ALL_GROUPS),
      doors: Object.fromEntries(Object.keys(DOORS).map((id) => [id, level.isDoorOpen(id)])),
      valveShut: stepIndex > AT.decon_valve,
      curtainOn: Boolean(level.curtainOn),
      interlock: stepIndex > AT.decon_interlock,
      arcUnlocked: Boolean(weapon?.has?.('arc')),
      usePrompt,
      cachesUsed: { ...cachesUsed },
      spokenLines: [...spoken],
      runStats: { ...runStats, seconds: Math.round(runStats.seconds) },
      ending,
      endShown,
      endFade: Number(endFade.toFixed(3)),
      checkpointKey: RECOVERY_CHECKPOINT_KEY,
      checkpoint: lastCheckpoint ? { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } } : null,
      steps: RECOVERY_STEPS.map((x) => x.id),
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
      return active ? Math.max(wakeFade, dipFade, endFade) : 0;
    },
    get runStats() {
      return { ...runStats, seconds: Math.round(runStats.seconds), ending, endShown };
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
    tickCinematic,
    dispose() {
      for (const off of unsubs) off?.();
    },
  };
}
