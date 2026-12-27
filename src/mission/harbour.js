/**
 * Mission controller for Level 4, OLD HARBOUR (geometry in world/harbour/harbourLevel.js, plan in
 * world/harbour/layout.js). Same surface as mission/spine.js. Four beats:
 *   1. Outer quay: take the Recovery rail rifle, break the patrol, cross the breach (2411) and the slip (2650).
 *   2. Gantry dry docks: over the drowned dock on the crane walkway (2411), the gantry (2650) and the jetty.
 *   3. Sluice approach: two waves round the lock, then the lock controls up on the 2650 gantry.
 *   4. The Sluice: turn the wheel in 2411, shift, watch 2650 drain, hold off the breach squad and get out
 *      through the Harbour Bulkhead on the dock floor.
 * Falling in the water is not the end: Holt is hauled back to the last solid floor he stood on, hurt.
 */
import { getControlPrompts } from '../core/input.js';
import {
  ALL_GROUPS, CACHES, DOCK, DOCK_Y, DOORS, ENEMY_SPECS, GALLERY_Y, GROUPS, LOCK_CONTROL, ORIGIN_X, RAIL_CRATE,
  SLUICE_WHEEL, SPAWNS, TRIGGERS, fallLimitFor, oldHarbourZoneFor,
} from '../world/harbour/layout.js';

export const HARBOUR_CHECKPOINT_KEY = 'sh-harbour-checkpoint';
/** Radio lines of this mission. A line with no recording yet shows as text only (fx/music.js). */
export const HARBOUR_VOICE_IDS = Object.freeze([
  'l4_wren_intro', 'l4_wren_rail', 'l4_wren_docks', 'l4_voss_harbour', 'l4_wren_lock', 'l4_wren_sluice', 'l4_wren_drain',
  'l4_garrick_breach', 'l4_wren_extract',
]);

const MISSION_ID = 'old-harbour';
const ARMOR_GROUP = 'l4-armor';
const WAKE_FADE_SECONDS = 1.1;
const END_FADE_SECONDS = 1.8;
const SLAM_LEAD = 3.35; // the hit in sfx-bulkhead-slam.mp3 is 3.6 s in, so it starts part way
const CACHE_RADIUS = 1.9;
const USE_BUFFER_SECONDS = 0.2; // like the shift's: a press just out of reach or mid shift still counts

// Falling in the water.
export const FALL_DAMAGE = 35;
const DIP_FADE_SECONDS = 0.7;
const FOOTING_SECONDS = 0.2; // how often the last solid floor is noted
const FOOTING_REACH = 0.8; // floor needed this far out on every side

// Pacing.
const PATROL_SECONDS = 2.4; // from the pickup to the patrol hearing it
const LOCK_REINF_ALIVE = 2;
const LOCK_REINF_MIN = 9;
const LOCK_REINF_SECONDS = 60;
const DRAIN_RUMBLE_SECONDS = 6;
const BREACH_SECONDS = 5.5; // from the shift back to the charges going off

const step = (id, label, sectionId, sectionTitle) => Object.freeze({ id, label, sectionId, sectionTitle });
export const HARBOUR_STEPS = Object.freeze([
  step('quay_arrive', 'take the rail rifle', 'l4-quay', 'Outer Quay'),
  step('quay_patrol', 'break the Recovery patrol', 'l4-quay', 'Outer Quay'),
  step('quay_cross', 'cross to the dry docks', 'l4-quay', 'Outer Quay'),
  step('docks_climb', 'climb the crane walkway', 'l4-docks', 'Gantry Dry Docks'),
  step('docks_cross', 'cross the drowned dock', 'l4-docks', 'Gantry Dry Docks'),
  step('docks_clear', 'clear the east apron', 'l4-docks', 'Gantry Dry Docks'),
  step('lock_fight', 'clear the lock', 'l4-lock', 'Sluice Approach'),
  step('lock_controls', 'throw the lock controls', 'l4-lock', 'Lock Controls'),
  step('sluice_enter', 'go through to the sluice', 'l4-lock', 'Lock Controls'),
  step('sluice_gate', 'open the main sluice', 'l4-sluice', 'The Sluice'),
  step('breach', 'hold off the breach squad', 'l4-sluice', 'The Sluice'),
  step('harbour_bulkhead', 'get out through the bulkhead', 'l4-sluice', 'Harbour Bulkhead'),
]);
const indexOf = (id) => HARBOUR_STEPS.findIndex((s) => s.id === id);
const AT = Object.freeze(Object.fromEntries(HARBOUR_STEPS.map((s, i) => [s.id, i])));
const ALIASES = Object.freeze({
  'l4-quay': 'quay_arrive', quay: 'quay_patrol', 'l4-docks': 'docks_climb', docks: 'docks_climb', 'l4-lock': 'lock_fight',
  lock: 'lock_fight', controls: 'lock_controls', 'l4-sluice': 'sluice_gate', sluice: 'sluice_gate', bulkhead: 'harbour_bulkhead',
  end: 'harbour_bulkhead',
});

/** Where each step starts when it is loaded instead of walked into, and in which era. */
export const STEP_START = Object.freeze({
  quay_arrive: [SPAWNS.lift, 1],
  quay_patrol: [SPAWNS.crate, 1],
  quay_cross: [SPAWNS.quayEdge, 1],
  docks_climb: [SPAWNS.docks, 0],
  docks_cross: [SPAWNS.walkway, 1],
  docks_clear: [SPAWNS.apronEast, 0],
  lock_fight: [SPAWNS.lock, 1],
  lock_controls: [SPAWNS.controls, 1],
  sluice_enter: [SPAWNS.sluiceGate, 1],
  sluice_gate: [SPAWNS.sluice, 1],
  breach: [SPAWNS.wheel, 1],
  harbour_bulkhead: [SPAWNS.bulkhead, 1],
});
/** Steps that save, with their checkpoint number. */
const CHECKPOINTS = Object.freeze({
  quay_arrive: 0, quay_patrol: 1, quay_cross: 2, docks_climb: 3, docks_cross: 4, docks_clear: 5, lock_fight: 6, lock_controls: 7, sluice_gate: 8, breach: 9, harbour_bulkhead: 10,
});

const CALLOUTS = Object.freeze({
  quay_arrive: { banner: ['OLD HARBOUR', 'OUTER QUAY, MERROW ARC 2650'] },
  quay_cross: { banner: ['PATROL DOWN', 'CROSS TO THE DRY DOCKS'] },
  docks_climb: {
    banner: ['GANTRY DRY DOCKS', 'NO ERA HAS THE WHOLE CROSSING'],
    radio: ['CONTROL', "The dock's drowned in 2650. There's a crane walkway up on your right in 2411, and our gantry meets it half way. The rest you'll have to stitch together.", 'l4_wren_docks'],
  },
  docks_cross: { banner: ['CRANE WALKWAY', 'MIND THE GAP IN THE GANTRY'] },
  docks_clear: { banner: ['EAST APRON', 'RECOVERY HOLDS THE LOCK GATE'] },
  lock_fight: { banner: ['SLUICE APPROACH', 'RECOVERY ON BOTH SIDES OF THE CLOCK'] },
  lock_controls: {
    banner: ['LOCK CLEAR', 'CONTROLS ON THE SOUTH GANTRY'],
    radio: ['CONTROL', 'The lock controls are up on the south gantry. They only have power in 2650.', 'l4_wren_lock'],
  },
  sluice_enter: { banner: ['LOCK RELEASED', 'THE SLUICE IS OPEN TO YOU'] },
  sluice_gate: {
    banner: ['THE SLUICE', 'DRY DOCK FLOODED TO THE COPING'],
    radio: ['CONTROL', "Your way out is on the floor of that dock, under four metres of water. The sluice wheel rusted solid before I was born. It won't have in 2411.", 'l4_wren_sluice'],
  },
  harbour_bulkhead: {
    banner: ['BREACH BROKEN', 'HARBOUR BULKHEAD OPEN'],
    radio: ['CONTROL', "That's all of them. Bulkhead's open, down on the dock floor. Go, Holt.", 'l4_wren_extract'],
  },
});

const cloneSpawn = (sp) => ({ x: Number(sp.x) || 0, y: Number(sp.y) || 0, z: Number(sp.z) || 0, yaw: Number(sp.yaw) || 0, pitch: Number(sp.pitch) || 0 });

export function createHarbourMission({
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
}) {
  // Registered once, dormant until the mission runs, so nothing is built or compiled mid level.
  for (const id of ALL_GROUPS) enemies?.spawnGroup(id, ENEMY_SPECS[id], { active: false });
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
  let reinforced = false; // the second wave at the lock is out
  let patrolAlerted = false;
  let drainAge = -1; // seconds since 2650 started to drain, -1 before
  let breachOut = false;
  let rumbleAt = 0;
  let lockShut = false; // the lock gate has closed behind Holt
  let usePrompt = '';
  let useBuffer = 0; // seconds a USE press is still good for
  let footing = null; // the last solid floor Holt stood on: { x, y, z, timeline }
  let footingIn = 0;
  let falls = 0;
  let lines = []; // radio lines waiting for their moment: { at, speaker, text, voice }
  const spoken = new Set(); // voices play once per run; a respawn only repeats the text
  const cachesUsed = {};
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0 };
  const dockPos = { x: (DOCK.minX + DOCK.maxX) / 2, y: DOCK_Y + 2, z: 0 };
  const wheelPos = { x: SLUICE_WHEEL.x, y: SLUICE_WHEEL.y + 1, z: SLUICE_WHEEL.z };

  const currentStep = () => HARBOUR_STEPS[stepIndex];
  const timelineNow = () => (getTimeline ? getTimeline() : 1);

  function countAlive(groupIds, timeline = null) {
    let alive = 0;
    for (const e of enemies?.enemies ?? []) {
      if (!e.active || e.state === 'DEAD' || !groupIds.includes(e.groupId)) continue;
      if (timeline === null || e.timeline === timeline) alive += 1;
    }
    return alive;
  }
  const QUAY_GROUPS = [GROUPS.patrolNow, GROUPS.patrolThen];
  const DOCK_GROUPS = [GROUPS.dockWalk, GROUPS.dockEast];
  const LOCK_GROUPS = [GROUPS.lockA, GROUPS.lockB];
  const SLUICE_GROUPS = [GROUPS.sluiceGuard, GROUPS.breach];

  // --- HUD ------------------------------------------------------------------------------------------
  const split = (groups) => `${countAlive(groups, 0)} in 2411, ${countAlive(groups, 1)} in 2650`;
  const relX = () => player.pos.x - ORIGIN_X;

  /** Beat 1: which era has the next stretch of quay. */
  function quayLeg() {
    const x = relX();
    if (x < 19.6) return [0, 'The quay is breached in 2650. Cross on the promenade.'];
    if (x < 28.6) return [1, 'The ferry slip is open water in 2411. Cross on the concrete.'];
    return null;
  }
  /** Beat 2: up the crane stair, over on the gantry, down to the caisson, then the jetty. */
  function dockLeg() {
    const { y } = player.pos;
    const x = relX();
    if (y < 2 && x < 50) return [0, 'Climb the crane stair on the south side.'];
    if (y > 2 && x < 50.6) return [0, 'Follow the crane walkway out over the dock.'];
    if (y > 2 && x < 57) return [1, 'The walkway stops. Take the gantry and jump the gap.'];
    if (y > 1) return [1, 'Go down the gantry stair to the caisson.'];
    if (x < 58.2) return [1, 'Cross the caisson to its east end.'];
    return [0, 'Take the timber jetty to the east apron.'];
  }
  /** Says what to do in this era, or to shift for it. */
  const inEra = ([era, text]) => (timelineNow() === era ? text : `Shift to ${era === 0 ? '2411' : '2650'}. ${text}`);
  const onGantry = () => player.pos.y > GALLERY_Y - 0.6;

  function getObjectiveLine() {
    if (!active) return '';
    switch (currentStep().id) {
      case 'quay_arrive':
        return timelineNow() === 1 ? 'Take the rail rifle from the Recovery case.' : 'The Recovery case is in 2650. Shift.';
      case 'quay_patrol':
        return `Break the Recovery patrol (${countAlive([GROUPS.patrolNow])} left).`;
      case 'quay_cross': {
        const leg = quayLeg();
        if (leg) return inEra(leg);
        return countAlive(QUAY_GROUPS) > 0 ? `The dock gate is locked down. Clear the quay: ${split(QUAY_GROUPS)}.` : 'Go through to the dry docks.';
      }
      case 'docks_climb':
      case 'docks_cross':
        return inEra(dockLeg());
      case 'docks_clear':
        return `Clear the east apron. ASF: ${split([GROUPS.dockEast])}.`;
      case 'lock_fight':
        return player.pos.x < TRIGGERS.lock.minX ? 'Go through to the lock.' : `Clear the lock. ASF: ${split(LOCK_GROUPS)}.`;
      case 'lock_controls':
        return inEra([1, onGantry() ? 'Throw the lock controls at the end of the gantry.' : 'Take the south gantry stair up to the lock controls.']);
      case 'sluice_enter':
        return 'The sluice gate is open. Go through.';
      case 'sluice_gate':
        return timelineNow() === 0 ? 'Turn the sluice wheel on the catwalk.' : 'The sluice wheel is seized in 2650. Turn it in 2411.';
      case 'breach':
        if (drainAge < 0) return 'The sluice is open. Shift to 2650.';
        return breachOut ? `Hold off the breach squad: ${split(SLUICE_GROUPS)}.` : 'The dock is draining. Watch the gate and the pump house.';
      case 'harbour_bulkhead':
        return inEra([1, 'Go down to the dock floor and out through the bulkhead.']);
      default:
        return '';
    }
  }

  const at = (x, z) => [ORIGIN_X + x, z];
  function getWaypoint() {
    switch (currentStep().id) {
      case 'quay_arrive':
        return [RAIL_CRATE.x, RAIL_CRATE.z];
      case 'quay_cross':
        return at(33.6, 0);
      case 'docks_climb':
      case 'docks_cross': {
        const { y } = player.pos;
        const x = relX();
        if (y < 2 && x < 50) return x < 38 || player.pos.z < 7.6 ? at(38, 9.3) : at(46.6, 9.3);
        if (y > 2 && x < 57) return at(58.4, 9.3);
        if (y > 1) return at(60.7, 0.4);
        return at(66.4, -2);
      }
      case 'lock_controls':
        return onGantry() ? [LOCK_CONTROL.x, LOCK_CONTROL.z] : at(77.2, 12.4);
      case 'sluice_enter':
        return [TRIGGERS.sluice.minX + 1, 0];
      case 'sluice_gate':
        return [SLUICE_WHEEL.x, SLUICE_WHEEL.z];
      case 'harbour_bulkhead':
        return player.pos.y > DOCK_Y + 1.5 && relX() < 126 ? at(107, 5.6) : [TRIGGERS.bulkhead.minX + 0.8, 0];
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
    hud.setWaypoint?.(wp ? wp[0] : NaN, wp ? wp[1] : NaN); // follows the climb leg by leg
    const line = ending ? '' : getObjectiveLine();
    if (!force && line === shownObjective) return;
    shownObjective = line;
    hud.setMissionActive(true);
    hud.setObjective(line, { kicker: currentStep().sectionTitle.toUpperCase(), visible: Boolean(line) });
    hud.setProgress?.(stepIndex / (HARBOUR_STEPS.length - 1), 'OLD HARBOUR');
  }

  function say(speaker, text, voice = null, delay = 0) {
    if (delay > 0) {
      lines.push({ at: clock + delay, speaker, text, voice });
      return;
    }
    hud?.radio?.(speaker, text);
    if (voice && !spoken.has(voice)) {
      spoken.add(voice);
      audio?.playVoice?.(voice);
    }
  }

  function showCallout(stepId) {
    const c = CALLOUTS[stepId];
    if (c?.banner) hud?.banner?.(c.banner[0], c.banner[1]);
    if (c?.radio) say(...c.radio);
  }

  // --- Doors and the sluice ---------------------------------------------------------------
  /** A bulkhead goes: the sample's hit lands with the door, plus a shake that fades with distance. */
  function slamDoor(id, open, { volume = 0.9, shake = 0.55, sound = true } = {}) {
    level.setDoorOpen(id, open);
    const def = DOORS[id];
    const pos = { x: def.x, y: def.y + 1.7, z: def.z };
    if (sound && !audio?.playSting?.('bulkheadSlam', { at: pos, volume, offset: SLAM_LEAD })) audio?.playDoorWarning?.(pos);
    const near = shake * Math.max(0.25, 1 - Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z) / 40);
    cameraRig?.addShakeTrauma?.(near);
    cameraRig?.addShove?.(pos, player, near * 0.7);
    if (input?.activeDevice === 'touch') input.vibrate?.(30);
    else if (input?.activeDevice === 'gamepad') input.rumble?.(0.6 * near + 0.1, 0.4 * near, 160);
  }

  /** The sluice as a loaded step finds it: shut, or long since open and the dock dry. */
  function setSluiceState(open) {
    drainAge = open ? DRAIN_RUMBLE_SECONDS : -1;
    level.turnWheel(open, { immediate: true });
    level.setDrain(open, { immediate: true });
  }

  /** 2411: a valve clunks and water hisses somewhere under the stones. Nothing else, yet. */
  function turnWheel() {
    level.turnWheel(true);
    audio?.playSluiceWheel?.(wheelPos);
    cameraRig?.addShakeTrauma?.(0.12);
    if (input?.activeDevice === 'touch') input.vibrate?.(20);
    else if (input?.activeDevice === 'gamepad') input.rumble?.(0.3, 0.2, 120);
    enterStep(AT.breach);
  }

  /** 2650: two centuries of open sluice arrive at once. */
  function startDrain() {
    drainAge = 0;
    rumbleAt = 0;
    level.setDrain(true);
    if (!audio?.playSting?.('scrubberPurge', { at: dockPos })) audio?.playExplosion?.(dockPos, { size: 1.6 });
    audio?.duckMusic?.(0.7);
    cameraRig?.addShakeTrauma?.(0.8);
    cameraRig?.addShove?.(dockPos, player, 0.4);
    hud?.banner?.('THE SLUICE', '239 YEARS OPEN. THE DOCK IS DRAINING');
    say('CONTROL', "It's going. The whole dock is going. Holt, what did you do? Never mind. Recovery heard that too.", 'l4_wren_drain', 1.2);
  }

  function updateDrain(dt, tl) {
    if (drainAge < 0) {
      if (currentStep().id === 'breach' && tl === 1) startDrain();
      return;
    }
    drainAge += dt;
    if (drainAge < DRAIN_RUMBLE_SECONDS && (rumbleAt -= dt) <= 0) {
      rumbleAt = 0.35;
      cameraRig?.addShakeTrauma?.(0.14 * (1 - drainAge / DRAIN_RUMBLE_SECONDS));
    }
  }

  // --- The rail rifle -----------------------------------------------------------------------------------
  /** Loaded past the pickup, Holt already carries it. Before it, the case is full and the slot is empty. */
  function syncRailRifle(owned) {
    level.setRailCrate(!owned);
    if (owned) weapon?.unlock?.('rail', { equip: false });
    else weapon?.lock?.('rail');
  }

  function updateRailCrate(tl) {
    const c = RAIL_CRATE;
    if (tl !== c.timeline || Math.hypot(player.pos.x - c.x, player.pos.z - c.z) > c.reach || Math.abs(player.pos.y - c.y) > 1.3) return;
    level.setRailCrate(false);
    weapon?.unlock?.('rail', { equip: true });
    audio?.playWeaponPickup?.();
    events?.emit('pickup', { id: c.id, kind: 'weapon', weapon: 'rail', amount: 1, timeline: tl });
    const how = { kbm: '5 or the wheel swaps to it.', gamepad: 'LB or the D-pad swaps to it.', touch: 'SWAP cycles to it.' }[input?.activeDevice] ?? '';
    hud?.hint?.(`Rail rifle: hold steady, it charges, then fires three. ${how}`, 5);
    advanceStep();
  }

  // --- Steps --------------------------------------------------------------------------------------------
  function releaseGroup(id, { alert = true } = {}) {
    enemies?.activateGroup(id, { alertPlayer: alert, resetBeforeActivate: true });
  }
  function dropGroups(ids) {
    for (const id of ids) enemies?.deactivateGroup(id);
  }

  /** Enemy groups for a step. `rebuild` is a load or respawn: everything not of this step is cleared. */
  function applyEnemies(stepId, rebuild) {
    const idx = AT[stepId];
    if (rebuild) dropGroups(ALL_GROUPS);
    // Bodies stay until Holt has left them behind.
    if (idx >= AT.docks_cross) dropGroups(QUAY_GROUPS);
    if (idx >= AT.lock_fight && rebuild) dropGroups(DOCK_GROUPS);
    if (idx >= AT.sluice_gate) dropGroups([...DOCK_GROUPS, ...LOCK_GROUPS]);
    if (stepId === 'quay_arrive' || (stepId === 'quay_patrol' && rebuild)) {
      patrolAlerted = false;
      releaseGroup(GROUPS.patrolNow, { alert: false });
    } else if (stepId === 'quay_cross') {
      releaseGroup(GROUPS.patrolThen, { alert: false }); // on patrol until they see Holt
    } else if (stepId === 'docks_climb') {
      releaseGroup(GROUPS.dockWalk, { alert: false });
    } else if (stepId === 'docks_cross') {
      if (rebuild) releaseGroup(GROUPS.dockWalk, { alert: false });
      releaseGroup(GROUPS.dockEast, { alert: false });
    } else if (stepId === 'docks_clear') {
      if (rebuild) releaseGroup(GROUPS.dockEast);
    } else if (stepId === 'lock_fight') {
      reinforced = false;
      releaseGroup(GROUPS.lockA);
    } else if (stepId === 'sluice_gate') {
      releaseGroup(GROUPS.sluiceGuard, { alert: false });
    } else if (stepId === 'breach') {
      breachOut = false;
    }
  }

  function applyDoors(stepId, immediate) {
    const idx = AT[stepId];
    const want = {
      docks: idx === AT.docks_climb, // each gate shuts behind Holt once he is well inside
      lock: idx === AT.lock_fight && !lockShut,
      sluice: idx === AT.sluice_enter,
      pump: false,
      bulkhead: idx >= AT.harbour_bulkhead,
    };
    if (idx === AT.harbour_bulkhead) want.pump = want.sluice = true;
    for (const [id, open] of Object.entries(want)) {
      if (immediate) level.setDoorOpen(id, open, { immediate });
      else if (level.isDoorOpen(id) !== open) slamDoor(id, open, id === 'docks' ? { volume: 0.55, shake: 0.3 } : undefined);
    }
  }

  function enterStep(nextIndex, { load = false, fromCheckpoint = false } = {}) {
    stepIndex = Math.max(0, Math.min(HARBOUR_STEPS.length - 1, nextIndex));
    const { id } = currentStep();
    const rebuild = load || fromCheckpoint;
    stepTime = 0;
    useBuffer = 0;
    ending = false;
    endShown = false;
    endFade = 0;
    if (id === 'lock_fight') lockShut = rebuild;
    if (rebuild) {
      lines = [];
      dipFade = 0;
      const [spawn, timeline] = STEP_START[id];
      const sp = fromCheckpoint && lastCheckpoint ? lastCheckpoint.spawn : spawn;
      const tl = fromCheckpoint && lastCheckpoint ? lastCheckpoint.timeline : timeline;
      // Doors first, so the teleport lands in the finished collision world.
      applyDoors(id, true);
      setSluiceState(AT[id] >= AT.breach);
      level.setLockReleased(AT[id] > AT.lock_controls);
      syncRailRifle(AT[id] > AT.quay_arrive);
      applyTimeline(tl, { renderNow: false });
      placePlayer(sp);
      footing = { x: sp.x, y: sp.y, z: sp.z, timeline: tl };
      resetSupplies();
    } else {
      applyDoors(id, false);
    }
    applyEnemies(id, rebuild);
    // A breach that is loaded instead of played has no water to wait for.
    if (id === 'breach' && rebuild) drainAge = BREACH_SECONDS - 1.2;

    if (id in CHECKPOINTS && !fromCheckpoint) checkpoint();
    if (id === 'quay_arrive') wakeFade = 1;
    showCallout(id);
    if (id === 'quay_arrive') {
      say('CONTROL', "Old Harbour, Holt. The ferries ran from here, and then the Authority poured a sea wall over it. Recovery dropped a weapons case on the landing. It's not locked.", 'l4_wren_intro', 0.7);
    } else if (id === 'quay_patrol') {
      say('CONTROL', "That's a Halden rail. Dockyard rivet driver, until Recovery got hold of it. It'll go through their heavy plate.", 'l4_wren_rail', 0.5);
    } else if (id === 'lock_fight') {
      say('ASF CMDR VOSS', 'You ran out of tower, Holt. There is nothing past that lock but the sea.', 'l4_voss_harbour', 0.8);
    } else if (id === 'breach' && !rebuild) {
      hud?.banner?.('SLUICE OPEN', 'SHIFT TO 2650');
    }
    syncHudObjective();
    hud?.sync();
    return getState();
  }

  const advanceStep = () => enterStep(stepIndex + 1);

  function placePlayer(sp) {
    player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
    cameraRig?.snap(player);
    lighting?.setZone(oldHarbourZoneFor(player.pos.x, player.pos.y));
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
      hud?.hint?.(hurt ? 'Crew locker: ammunition and first aid.' : 'Crew locker: ammunition topped up.', 2.6);
      hud?.sync();
      return;
    }
  }

  // --- Things with a USE prompt --------------------------------------------------------------------------
  const USABLES = {
    lock_controls: { spec: LOCK_CONTROL, text: 'to throw the lock controls', wrongEra: 'No power to the lock in 2411. Shift to 2650.' },
    sluice_gate: { spec: SLUICE_WHEEL, text: 'to turn the sluice wheel', wrongEra: 'Seized solid in 2650. Shift to 2411.' },
  };

  function setUsePrompt(text, available) {
    if (text === usePrompt) return;
    usePrompt = text;
    input?.setUseAvailable?.(available);
    if (text) hud?.hint?.(text, Infinity);
    else hud?.clearHint?.();
  }

  function updateUse(tl) {
    const target = USABLES[currentStep().id];
    const s = target?.spec;
    const near = s && Math.hypot(player.pos.x - s.x, player.pos.z - s.z) <= s.reach && Math.abs(player.pos.y - s.y) < 1.2;
    if (!near) {
      setUsePrompt('', false);
      return;
    }
    if (tl !== s.timeline) {
      useBuffer = 0; // answered here; it must not go off after a shift
      setUsePrompt(target.wrongEra, false);
      return;
    }
    setUsePrompt(`${getControlPrompts(input ? input.activeDevice : 'kbm').hints.use} ${target.text}`, true);
    if (useBuffer <= 0) return;
    useBuffer = 0;
    setUsePrompt('', false);
    activateUsable();
  }

  function activateUsable() {
    if (currentStep().id === 'lock_controls') {
      level.setLockReleased(true);
      audio?.playLockoutReadyTick?.();
      advanceStep();
    } else if (currentStep().id === 'sluice_gate') {
      turnWheel();
    }
  }

  // --- Falling in the water ---------------------------------------------------------------------------------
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

  /** True when Holt was in the water this tick. A fall he cannot afford kills him like anything else. */
  function updateFall(tl) {
    if (player.pos.y >= fallLimitFor(player.pos.x, player.pos.z, tl, level.drained)) return false;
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
    hud?.hint?.('Pulled out of the water. Watch your footing.', 2.6);
    return true;
  }

  // --- Per step logic --------------------------------------------------------------------------------------
  function updatePatrol() {
    if (!patrolAlerted && (stepTime >= PATROL_SECONDS || player.pos.x > TRIGGERS.patrol.minX)) {
      patrolAlerted = true;
      for (const e of enemies?.enemies ?? []) if (e.groupId === GROUPS.patrolNow && e.active && e.state === 'IDLE') e.alertToward(player.pos);
      say('ASF', 'Contact on the landing. He has the case open.');
    }
    if (countAlive([GROUPS.patrolNow]) === 0) advanceStep();
  }

  function updateLock() {
    if (player.pos.x < TRIGGERS.lock.minX) return;
    if (!lockShut) {
      lockShut = true;
      slamDoor('lock', false, { volume: 0.6, shake: 0.3 });
    }
    if (!reinforced && stepTime >= LOCK_REINF_MIN && (countAlive([GROUPS.lockA]) <= LOCK_REINF_ALIVE || stepTime >= LOCK_REINF_SECONDS)) {
      reinforced = true;
      releaseGroup(GROUPS.lockB);
      hud?.banner?.('HEAVY ARMOR', 'ONE IN EACH ERA');
      say('ASF', 'Recovery two on the lock. Heavies lead.');
    }
    if (reinforced && countAlive(LOCK_GROUPS) === 0) advanceStep();
  }

  function updateBreach() {
    if (breachOut) {
      if (countAlive(SLUICE_GROUPS) === 0) advanceStep();
      return;
    }
    // The dock floor has to be out of the water before anyone is sent across it.
    if (drainAge < BREACH_SECONDS || !level.drained) return;
    breachOut = true;
    slamDoor('pump', true, { volume: 1, shake: 0.7 });
    slamDoor('sluice', true, { shake: 0.4, sound: false });
    releaseGroup(GROUPS.breach);
    hud?.banner?.('BREACH SQUAD', 'PUMP HOUSE AND THE GATE BEHIND YOU');
    say('COL GARRICK', 'Sergeant, that device is not yours. Voss, take the watch. Bring him back breathing if you can.', 'l4_garrick_breach');
  }

  function updateBulkhead(tl) {
    const t = TRIGGERS.bulkhead;
    if (tl !== 1 || player.pos.x < t.minX || Math.abs(player.pos.z) > t.halfZ || player.pos.y > t.maxY) return;
    ending = true;
    setUsePrompt('', false);
    slamDoor('bulkhead', false, { volume: 0.8, shake: 0.35 });
    syncHudObjective();
  }

  function updateEnding(dt) {
    if (endShown) return;
    endFade = Math.min(1, endFade + dt / END_FADE_SECONDS);
    if (endFade < 1) return;
    endShown = true;
    onComplete?.({ ...runStats, seconds: Math.round(runStats.seconds) });
  }

  function tick(dt, cmd = null) {
    if (!active || !player) return;
    lighting?.setZone(oldHarbourZoneFor(player.pos.x, player.pos.y));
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

    const due = lines.filter((l) => clock >= l.at);
    if (due.length) {
      lines = lines.filter((l) => clock < l.at);
      for (const l of due) say(l.speaker, l.text, l.voice);
    }
    updateDrain(dt, tl);
    if (ending) {
      updateEnding(dt);
      return;
    }
    if (updateFall(tl)) return;
    updateFooting(dt, tl);

    const { pos } = player;
    switch (currentStep().id) {
      case 'quay_arrive':
        updateRailCrate(tl);
        break;
      case 'quay_patrol':
        updatePatrol();
        break;
      case 'quay_cross':
        if (pos.x >= TRIGGERS.docksGate.minX && countAlive(QUAY_GROUPS) === 0) advanceStep();
        break;
      case 'docks_climb':
        // Only on the gantry itself: a jump that clips the height on the way does not count.
        if (pos.x >= TRIGGERS.walkway.minX && pos.y >= TRIGGERS.walkway.minY && player.grounded) advanceStep();
        break;
      case 'docks_cross':
        if (pos.x >= TRIGGERS.apronEast.minX && player.grounded) advanceStep();
        break;
      case 'docks_clear':
        if (countAlive([GROUPS.dockEast]) === 0) advanceStep();
        break;
      case 'lock_fight':
        updateLock();
        break;
      case 'sluice_enter':
        if (pos.x >= TRIGGERS.sluice.minX) advanceStep();
        break;
      case 'breach':
        updateBreach();
        break;
      case 'harbour_bulkhead':
        updateBulkhead(tl);
        break;
      default:
    }

    updateUse(tl);
    useBuffer = Math.max(0, useBuffer - dt);
    updateCaches(tl);
    // The objective names the era, the height and the head count, so it follows them.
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
      checkpointNumber: CHECKPOINTS[s.id] ?? 0,
      timeline,
      spawn: cloneSpawn(customSpawn ?? spawn),
      savedAt: Date.now(),
    };
    try {
      window.localStorage.setItem(HARBOUR_CHECKPOINT_KEY, JSON.stringify(lastCheckpoint));
    } catch {
      // Storage can be blocked; the checkpoint still works for this page.
    }
    return { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } };
  }

  function readCheckpoint() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(HARBOUR_CHECKPOINT_KEY) || 'null');
      const idx = raw ? indexOf(raw.stepId) : -1;
      if (idx < 0) return null;
      const [spawn, timeline] = STEP_START[raw.stepId];
      return { ...raw, stepIndex: idx, timeline: raw.timeline === 0 || raw.timeline === 1 ? raw.timeline : timeline, spawn: cloneSpawn(raw.spawn ?? spawn) };
    } catch {
      return null;
    }
  }

  function clearCheckpoint() {
    lastCheckpoint = null;
    try {
      window.localStorage.removeItem(HARBOUR_CHECKPOINT_KEY);
    } catch {
      // Ignore storage errors.
    }
    return true;
  }

  // --- Lifecycle -------------------------------------------------------------------------------------------------
  function start({ fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
    active = true;
    clock = 0;
    wakeFade = 0;
    falls = 0;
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
    active = false;
    lines = [];
    wakeFade = 0;
    dipFade = 0;
    endFade = 0;
    ending = false;
    setUsePrompt('', false);
    dropGroups(ALL_GROUPS);
    pickups?.setGroupActive(ARMOR_GROUP, false);
    pickups?.clearAmmoDrops?.();
    setSluiceState(false);
    level.setLockReleased(false);
    level.setRailCrate(true);
    weapon?.lock?.('rail');
    for (const id of Object.keys(DOORS)) level.setDoorOpen(id, false, { immediate: true });
    if (restoreSandbox) {
      enemies?.activateGroup('merrow', { alertPlayer: false, resetBeforeActivate: true });
      pickups?.resetGroup('merrow', { active: true });
    }
    syncHudObjective();
    hud?.sync();
    return getState();
  }

  function resolveStep(target) {
    if (Number.isFinite(target)) return Math.max(0, Math.min(HARBOUR_STEPS.length - 1, Math.floor(target)));
    const key = String(target ?? '').trim().toLowerCase();
    return indexOf(ALIASES[key] ?? key);
  }

  function skipTo(target, { renderNow = true } = {}) {
    const idx = resolveStep(target);
    if (idx < 0) return { ok: false, reason: `Unknown mission step: ${target}`, state: getState() };
    active = true;
    enemies?.deactivateGroup('merrow');
    player.refillArmor();
    enterStep(idx, { load: true });
    checkpoint();
    if (renderNow) post?.render(1 / 60);
    return { ok: true, state: getState() };
  }

  /** Debug: finishes the current step as if it had been played. */
  function completeStep({ renderNow = true } = {}) {
    if (!active) return { ok: false, reason: 'Mission is not active', state: getState() };
    const { id } = currentStep();
    if (id === 'sluice_gate') turnWheel();
    else if (stepIndex < HARBOUR_STEPS.length - 1) {
      if (id === 'quay_arrive') syncRailRifle(true);
      if (id === 'quay_patrol') dropGroups([GROUPS.patrolNow]);
      if (id === 'quay_cross') dropGroups(QUAY_GROUPS);
      if (id === 'docks_clear') dropGroups(DOCK_GROUPS);
      if (id === 'lock_fight') dropGroups(LOCK_GROUPS);
      if (id === 'lock_controls') level.setLockReleased(true);
      if (id === 'breach') {
        dropGroups(SLUICE_GROUPS);
        setSluiceState(true);
      }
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
  ];

  /** What the music director should do: 'off', 'auto' (by nearby fighting) or 'climax'. */
  function getMusic() {
    const { id } = currentStep();
    if (ending || id === 'harbour_bulkhead') return 'off';
    if (id === 'breach' || (id === 'lock_fight' && reinforced)) return 'climax';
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
      music: getMusic(),
      escapementUnlocked: true,
      stepTime: Number(stepTime.toFixed(2)),
      patrolAlerted,
      reinforced,
      breachOut,
      falls,
      remaining: countAlive(ALL_GROUPS),
      doors: Object.fromEntries(Object.keys(DOORS).map((id) => [id, level.isDoorOpen(id)])),
      drain: Number(level.drain.toFixed(3)),
      drained: level.drained,
      sluiceOpen: AT[s.id] >= AT.breach,
      railUnlocked: Boolean(weapon?.has?.('rail')),
      usePrompt,
      cachesUsed: { ...cachesUsed },
      spokenLines: [...spoken],
      runStats: { ...runStats, seconds: Math.round(runStats.seconds) },
      ending,
      endShown,
      endFade: Number(endFade.toFixed(3)),
      checkpointKey: HARBOUR_CHECKPOINT_KEY,
      checkpoint: lastCheckpoint ? { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } } : null,
      steps: HARBOUR_STEPS.map((x) => x.id),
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
    dispose() {
      for (const off of unsubs) off?.();
    },
  };
}
