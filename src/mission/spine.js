/**
 * Mission controller for Level 3, THE SPINE (geometry in world/spine/spineLevel.js, plan in
 * world/spine/layout.js). Same surface as mission/scrubberHalls.js. Four beats:
 *   1. Lower atrium: break Voss's forward scouts, then cross on the terrace (2411) and the pier (2650).
 *   2. The shaft: climb on ledges that stand in one era each, then throw the sluice lock override (2650).
 *   3. Spillway: two waves across the basin (2650) and the exchange floor (2411).
 *   4. Crown: up the 2411 stair and the 2650 gantry, release the pressure, hold off the breach squad and
 *      get into the crown lift.
 * Falling in the water is not the end: Holt is hauled back to the last solid floor he stood on, hurt.
 */
import { getControlPrompts } from '../core/input.js';
import {
  ALL_GROUPS, CACHES, CROWN_Y, DOORS, ENEMY_SPECS, GROUPS, MANIFOLD, MANIFOLD_CORE, MEZZ_Y, ORIGIN_X, OVERRIDE,
  SPAWNS, TRIGGERS, WEAPON_PICKUP, fallLimitFor, spineZoneFor,
} from '../world/spine/layout.js';

export const SPINE_CHECKPOINT_KEY = 'sh-spine-checkpoint';
/** Radio lines of this mission. A line with no recording yet shows as text only (fx/music.js). */
export const SPINE_VOICE_IDS = Object.freeze([
  'l3_wren_intro', 'l3_wren_shaft', 'l3_voss_spine', 'l3_wren_spillway', 'l3_wren_crown', 'l3_wren_extract',
]);

const MISSION_ID = 'the-spine';
const ARMOR_GROUP = 'l3-armor';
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
const AMBUSH_SECONDS = 3.6; // the scouts open up after this, or once Holt leaves the lift
const AMBUSH_X = ORIGIN_X + 5.6;
const SPILL_REINF_ALIVE = 2;
const SPILL_REINF_MIN = 9;
const SPILL_REINF_SECONDS = 60;
const RELEASE_DOOR_SECONDS = 2.8; // from the release to the service locks blowing open
const RELEASE_FULL_SECONDS = 16;
const RELEASE_IDLE = 0.32; // the crown keeps venting until Holt is out

const step = (id, label, sectionId, sectionTitle) => Object.freeze({ id, label, sectionId, sectionTitle });
export const SPINE_STEPS = Object.freeze([
  step('relay_rise', 'break the forward scouts', 'l3-atrium', 'Relay Rise'),
  step('atrium_cross', 'cross to the hoist shaft', 'l3-atrium', 'Lower Atrium'),
  step('shaft_climb', 'climb the alternating shaft', 'l3-shaft', 'The Alternating Shaft'),
  step('shaft_upper', 'reach the sluice deck', 'l3-shaft', 'The Alternating Shaft'),
  step('sluice_override', 'throw the sluice lock override', 'l3-shaft', 'Sluice Deck'),
  step('spillway_enter', 'enter the spillway', 'l3-spillway', 'Reservoir Spillway'),
  step('spillway_fight', 'clear the spillway', 'l3-spillway', 'Reservoir Spillway'),
  step('crown_climb', 'climb to the crown', 'l3-crown', 'Crown Spillway'),
  step('crown_release', 'release the crown pressure', 'l3-crown', 'Crown Spillway'),
  step('breach', 'hold off the breach squad', 'l3-crown', 'Crown Spillway'),
  step('crown_lift', 'get into the crown lift', 'l3-crown', 'Crown Lift'),
]);
const indexOf = (id) => SPINE_STEPS.findIndex((s) => s.id === id);
const AT = Object.freeze(Object.fromEntries(SPINE_STEPS.map((s, i) => [s.id, i])));
const ALIASES = Object.freeze({
  'l3-atrium': 'relay_rise', atrium: 'atrium_cross', 'l3-shaft': 'shaft_climb', shaft: 'shaft_climb', sluice: 'sluice_override',
  'l3-spillway': 'spillway_fight', spillway: 'spillway_fight', 'l3-crown': 'crown_climb', crown: 'crown_release',
  lift: 'crown_lift', end: 'crown_lift',
});

/** Where each step starts when it is loaded instead of walked into, and in which era. */
export const STEP_START = Object.freeze({
  relay_rise: [SPAWNS.lift, 1],
  atrium_cross: [SPAWNS.atriumEdge, 1],
  shaft_climb: [SPAWNS.shaft, 0],
  shaft_upper: [SPAWNS.shaftUpper, 1],
  sluice_override: [SPAWNS.sluice, 0],
  spillway_enter: [SPAWNS.bulkhead, 1],
  spillway_fight: [SPAWNS.spillway, 1],
  crown_climb: [SPAWNS.spillwayEast, 0],
  crown_release: [SPAWNS.crown, 1],
  breach: [SPAWNS.manifold, 1],
  crown_lift: [SPAWNS.crownEast, 1],
});
/** Steps that save, with their checkpoint number. */
const CHECKPOINTS = Object.freeze({
  relay_rise: 0, atrium_cross: 1, shaft_climb: 2, shaft_upper: 3, sluice_override: 4, spillway_fight: 5, crown_climb: 6, crown_release: 7, breach: 8, crown_lift: 9,
});

const CALLOUTS = Object.freeze({
  relay_rise: { banner: ['THE SPINE', 'RESERVOIR SUMP, MERROW ARC 2650'] },
  atrium_cross: { banner: ['SCOUTS DOWN', 'CROSS TO THE HOIST SHAFT'] },
  shaft_climb: {
    banner: ['THE SHAFT', 'NO ERA HAS THE WHOLE CLIMB'],
    radio: ['CONTROL', 'Half that climb is scaffold in 2411, half is gantry in 2650. Change over as you go, Holt. You can shift in the air.', 'l3_wren_shaft'],
  },
  shaft_upper: { banner: ['HALFWAY', 'SLUICE DECK ABOVE'] },
  sluice_override: { radio: ['CONTROL', 'Sluice lock is on the north wall. It only has pressure behind it in 2650.'] },
  spillway_enter: { banner: ['SLUICE OPEN', 'UPPER RESERVOIR UNSEALED'] },
  spillway_fight: { banner: ['RESERVOIR SPILLWAY', 'RECOVERY ON BOTH SIDES OF THE CLOCK'] },
  crown_climb: {
    banner: ['SPILLWAY CLEAR', 'CLIMB TO THE CROWN'],
    radio: ['CONTROL', "Take the exchange stair up to the mezzanine, then the gantry in your own time. The crown lift won't move until you vent the manifold.", 'l3_wren_crown'],
  },
  crown_release: { banner: ['THE CROWN', 'RELEASE THE PRESSURE'] },
  breach: { banner: ['PRESSURE RELEASE', 'CROWN VENTING'] },
  crown_lift: {
    banner: ['BREACH BROKEN', 'CROWN LIFT OPEN'],
    radio: ['CONTROL', "Lift's open and I'm holding it. Get in, Holt. Now.", 'l3_wren_extract'],
  },
});

const cloneSpawn = (sp) => ({ x: Number(sp.x) || 0, y: Number(sp.y) || 0, z: Number(sp.z) || 0, yaw: Number(sp.yaw) || 0, pitch: Number(sp.pitch) || 0 });

export function createSpineMission({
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
}) {
  // Registered once, dormant until the mission runs, so nothing is built or compiled mid level.
  for (const id of ALL_GROUPS) enemies?.spawnGroup(id, ENEMY_SPECS[id], { active: false });
  pickups?.addGroup(ARMOR_GROUP, level.armorSpecs, { active: false });
  pickups?.addWeapon(ARMOR_GROUP, WEAPON_PICKUP, { active: false });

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
  let reinforced = false; // the second spillway wave is out
  let ambushSprung = false;
  let releaseAge = -1; // seconds since the release, -1 before
  let breachOut = false;
  let rumbleAt = 0;
  let usePrompt = '';
  let useBuffer = 0; // seconds a USE press is still good for
  let footing = null; // the last solid floor Holt stood on: { x, y, z, timeline }
  let footingIn = 0;
  let falls = 0;
  let lines = []; // radio lines waiting for their moment: { at, speaker, text, voice }
  const spoken = new Set(); // voices play once per run; a respawn only repeats the text
  const cachesUsed = {};
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0 };
  const alarmPos = { x: MANIFOLD_CORE.x, y: CROWN_Y + 6, z: 0 };
  const corePos = { x: MANIFOLD_CORE.x, y: CROWN_Y + 5, z: 0 };

  const currentStep = () => SPINE_STEPS[stepIndex];
  const timelineNow = () => (getTimeline ? getTimeline() : 1);

  function countAlive(groupIds, timeline = null) {
    let alive = 0;
    for (const e of enemies?.enemies ?? []) {
      if (!e.active || e.state === 'DEAD' || !groupIds.includes(e.groupId)) continue;
      if (timeline === null || e.timeline === timeline) alive += 1;
    }
    return alive;
  }
  const ATRIUM_GROUPS = [GROUPS.scoutsNow, GROUPS.scoutsThen];
  const SHAFT_GROUPS = [GROUPS.shaftLow, GROUPS.shaftHigh];
  const SPILL_GROUPS = [GROUPS.spillA, GROUPS.spillB];

  // --- HUD ------------------------------------------------------------------------------------------
  const split = (groups) => `${countAlive(groups, 0)} in 2411, ${countAlive(groups, 1)} in 2650`;
  const relX = () => player.pos.x - ORIGIN_X;

  /** The next leg of the climb: which era it stands in and what it is. */
  function climbLeg() {
    const { y } = player.pos;
    const x = relX();
    if (y < 2.9) return [0, 'Climb the scaffold stair on the south side.'];
    if (y < 5.9) return [1, 'Follow the gantry round to the east stair.'];
    if (y < 8.8) return x > 43 ? [0, 'Go west along the boards. Jump the gap and shift in the air.'] : [1, 'Take the west gantry stair up.'];
    return [0, 'Take the last scaffold stair up to the sluice deck.'];
  }
  function crossLeg() {
    const x = relX();
    if (x < 13.8) return [0, 'The catwalk is gone in 2650. Cross on the lobby terrace.'];
    if (x < 23.6) return [1, 'The terrace stops at the footing. Cross on the pressure pier.'];
    return [0, 'Go on over the east terrace to the hoist shaft.'];
  }
  /** Says what to do in this era, or to shift for it. */
  const inEra = ([era, text]) => (timelineNow() === era ? text : `Shift to ${era === 0 ? '2411' : '2650'}. ${text}`);
  const onMezz = () => player.pos.y > MEZZ_Y - 0.6;

  function getObjectiveLine() {
    if (!active) return '';
    switch (currentStep().id) {
      case 'relay_rise':
        return `Break the forward scouts (${countAlive([GROUPS.scoutsNow])} left). They hold the pier.`;
      case 'atrium_cross': {
        const left = countAlive(ATRIUM_GROUPS);
        if (player.pos.x < TRIGGERS.atriumCrossed.minX || left === 0) return inEra(crossLeg());
        return `The shaft gate is locked down. Clear the last scouts: ${split(ATRIUM_GROUPS)}.`;
      }
      case 'shaft_climb':
      case 'shaft_upper':
        return player.pos.x < ORIGIN_X + 34.8 ? 'Go into the shaft.' : inEra(climbLeg());
      case 'sluice_override':
        return timelineNow() === 1 ? 'Throw the sluice lock override on the north wall.' : 'The sluice lock is in 2650. Shift.';
      case 'spillway_enter':
        return 'The upper reservoir is open. Go through.';
      case 'spillway_fight':
        return `Clear the spillway. ASF: ${split(SPILL_GROUPS)}.`;
      case 'crown_climb':
        if (!onMezz()) return inEra([0, 'Climb the south stair to the mezzanine.']);
        return inEra([1, 'Take the east gantry stair up to the crown.']);
      case 'crown_release':
        return timelineNow() === 1 ? 'Release the pressure at the crown manifold.' : 'There is no manifold in 2411. Shift to 2650.';
      case 'breach':
        return breachOut ? `Hold off the breach squad: ${split([GROUPS.breach])}.` : 'The crown is venting. Watch the service locks.';
      case 'crown_lift':
        return timelineNow() === 1 ? 'Get into the crown lift.' : 'The crown lift is in 2650. Shift.';
      default:
        return '';
    }
  }

  const at = (x, z) => [ORIGIN_X + x, z];
  function getWaypoint() {
    switch (currentStep().id) {
      case 'atrium_cross':
        return at(30.6, 0);
      case 'shaft_climb':
      case 'shaft_upper': {
        const { y } = player.pos;
        if (relX() < 34.8) return at(36, 0);
        if (y < 2.9) return relX() < 37.6 || player.pos.z < 5.8 ? at(37.2, 7.3) : at(47.5, 7.3);
        if (y < 5.9) return at(52.1, -6.4);
        if (y < 8.8) return relX() > 43 ? at(40.4, -7.3) : at(36.5, 2.6);
        return at(54.6, 7.3);
      }
      case 'sluice_override':
        return [OVERRIDE.x, OVERRIDE.z];
      case 'spillway_enter':
        return [TRIGGERS.spillway.minX + 1, 0];
      case 'crown_climb':
        return onMezz() ? at(103.8, -4.6) : at(81.6, 14.6);
      case 'crown_release':
        return [MANIFOLD.x, MANIFOLD.z];
      case 'crown_lift':
        return [TRIGGERS.lift.minX + 0.6, 0];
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
    hud.setProgress?.(stepIndex / (SPINE_STEPS.length - 1), 'THE SPINE');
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

  // --- Doors, sluice and pressure release ---------------------------------------------------------------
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

  function setReleaseState(on, { immediate = false } = {}) {
    releaseAge = on ? (immediate ? RELEASE_FULL_SECONDS : 0) : -1;
    level.setPurge(on ? (immediate ? RELEASE_IDLE : 1) : 0, { immediate: immediate || !on });
    level.turnValve(on, { immediate: immediate || !on });
    if (!on) lighting?.setBlastLight?.(null, 0);
  }

  /** The release: the manifold roars, the alarms come up, and the service locks blow open behind it. */
  function startRelease() {
    setReleaseState(true);
    rumbleAt = 0;
    if (!audio?.playSting?.('scrubberPurge', { at: corePos })) audio?.playExplosion?.(corePos, { size: 1.6 });
    cameraRig?.addShakeTrauma?.(0.9);
    cameraRig?.addShove?.(corePos, player, 0.5);
    enterStep(AT.breach);
  }

  function updateRelease(dt) {
    if (releaseAge < 0) return;
    const before = releaseAge;
    releaseAge += dt;
    if (before < RELEASE_FULL_SECONDS && releaseAge >= RELEASE_FULL_SECONDS) level.setPurge(RELEASE_IDLE);
    const k = level.purge;
    if (k > 0.4 && (rumbleAt -= dt) <= 0) {
      rumbleAt = 0.35;
      cameraRig?.addShakeTrauma?.(0.12 * k);
    }
    // One pooled light swings round the crown in time with the alarm lamps.
    if (timelineNow() === 1) {
      const a = releaseAge * 2.4;
      alarmPos.x = MANIFOLD_CORE.x + Math.cos(a) * 7;
      alarmPos.z = Math.sin(a) * 9;
      const pulse = 0.5 + 0.5 * Math.sin(releaseAge * 7.5);
      lighting?.setBlastLight?.(alarmPos, k * (0.3 + 0.6 * pulse), Math.sin(releaseAge * 2.4) > 0 ? '#ff2a14' : '#ff8a1c');
    }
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
    if (idx >= AT.shaft_upper) dropGroups(ATRIUM_GROUPS);
    if (idx >= AT.spillway_fight) dropGroups(SHAFT_GROUPS);
    if (idx >= AT.breach) dropGroups(SPILL_GROUPS);
    if (stepId === 'relay_rise') {
      ambushSprung = false;
      releaseGroup(GROUPS.scoutsNow, { alert: false });
    } else if (stepId === 'atrium_cross') {
      releaseGroup(GROUPS.scoutsThen, { alert: false }); // on patrol until they see Holt
    } else if (stepId === 'shaft_climb') {
      releaseGroup(GROUPS.shaftLow, { alert: false });
    } else if (stepId === 'shaft_upper') {
      releaseGroup(GROUPS.shaftHigh, { alert: false });
    } else if (stepId === 'spillway_fight') {
      reinforced = false;
      releaseGroup(GROUPS.spillA);
    } else if (stepId === 'breach') {
      breachOut = false;
    }
  }

  function applyDoors(stepId, immediate) {
    const idx = AT[stepId];
    const want = {
      shaft: idx >= AT.shaft_climb,
      bulkhead: idx === AT.spillway_enter, // shuts behind Holt once he is in
      breachN: idx >= AT.crown_lift,
      breachS: idx >= AT.crown_lift,
      lift: idx >= AT.crown_lift,
    };
    level.setSluice(idx >= AT.spillway_enter, { immediate });
    for (const [id, open] of Object.entries(want)) {
      if (immediate) level.setDoorOpen(id, open, { immediate });
      else if (level.isDoorOpen(id) !== open) slamDoor(id, open, id === 'shaft' ? { volume: 0.55, shake: 0.3 } : undefined);
    }
  }

  function enterStep(nextIndex, { load = false, fromCheckpoint = false } = {}) {
    stepIndex = Math.max(0, Math.min(SPINE_STEPS.length - 1, nextIndex));
    const { id } = currentStep();
    const rebuild = load || fromCheckpoint;
    stepTime = 0;
    useBuffer = 0;
    ending = false;
    endShown = false;
    endFade = 0;
    if (rebuild) {
      lines = [];
      dipFade = 0;
      const [spawn, timeline] = STEP_START[id];
      const sp = fromCheckpoint && lastCheckpoint ? lastCheckpoint.spawn : spawn;
      const tl = fromCheckpoint && lastCheckpoint ? lastCheckpoint.timeline : timeline;
      // Doors first, so the teleport lands in the finished collision world.
      applyDoors(id, true);
      setReleaseState(AT[id] >= AT.breach, { immediate: true });
      applyTimeline(tl, { renderNow: false });
      placePlayer(sp);
      footing = { x: sp.x, y: sp.y, z: sp.z, timeline: tl };
      resetSupplies();
    } else {
      applyDoors(id, false);
    }
    applyEnemies(id, rebuild);
    // A breach that is loaded instead of played has no release to wait for.
    if (id === 'breach' && rebuild) releaseAge = RELEASE_DOOR_SECONDS - 1.2;

    if (id in CHECKPOINTS && !fromCheckpoint) checkpoint();
    if (id === 'relay_rise') wakeFade = 1;
    showCallout(id);
    if (id === 'relay_rise') {
      say('CONTROL', "That's the Spine, Holt. Every drop the Arc drinks comes down it. The low catwalk's gone, but in 2411 this was the Calder Exchange, and the lobby's still there.", 'l3_wren_intro', 0.7);
    } else if (id === 'spillway_fight') {
      say('ASF CMDR VOSS', 'You keep climbing, Holt. There is nothing above you but water and me.', 'l3_voss_spine', 0.8);
      say('CONTROL', "He's got squads in both years. The piers will carry you in NOW. In THEN that whole floor is glass, so you've no cover but the stock.", 'l3_wren_spillway', 6.4);
    }
    syncHudObjective();
    hud?.sync();
    return getState();
  }

  const advanceStep = () => enterStep(stepIndex + 1);

  function placePlayer(sp) {
    player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
    cameraRig?.snap(player);
    lighting?.setZone(spineZoneFor(player.pos.x));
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
    sluice_override: { spec: OVERRIDE, text: 'to throw the sluice lock', wrongEra: 'No sluice in 2411. Shift to 2650.' },
    crown_release: { spec: MANIFOLD, text: 'to release the pressure', wrongEra: 'No manifold in 2411. Shift to 2650.' },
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
    if (currentStep().id === 'sluice_override') {
      audio?.playLockoutReadyTick?.();
      advanceStep();
    } else if (currentStep().id === 'crown_release') {
      startRelease();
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
    if (player.pos.y >= fallLimitFor(player.pos.x)) return false;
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
  function updateRise() {
    if (!ambushSprung && (stepTime >= AMBUSH_SECONDS || player.pos.x > AMBUSH_X)) {
      ambushSprung = true;
      for (const e of enemies?.enemies ?? []) if (e.groupId === GROUPS.scoutsNow && e.active && e.state === 'IDLE') e.alertToward(player.pos);
      say('ASF', 'Lift is up. It is him. Hold the pier.');
    }
    if (countAlive([GROUPS.scoutsNow]) === 0) advanceStep();
  }

  function updateSpillway() {
    if (!reinforced && stepTime >= SPILL_REINF_MIN && (countAlive([GROUPS.spillA]) <= SPILL_REINF_ALIVE || stepTime >= SPILL_REINF_SECONDS)) {
      reinforced = true;
      releaseGroup(GROUPS.spillB);
      hud?.banner?.('HEAVY ARMOR', 'ONE IN EACH ERA');
      say('ASF', 'Recovery two, on the floor. Heavies lead.');
    }
    if (reinforced && countAlive(SPILL_GROUPS) === 0) advanceStep();
  }

  function updateBreach() {
    if (breachOut) {
      if (countAlive([GROUPS.breach]) === 0) advanceStep();
      return;
    }
    if (releaseAge < RELEASE_DOOR_SECONDS) return;
    breachOut = true;
    slamDoor('breachN', true, { volume: 1, shake: 0.7 });
    slamDoor('breachS', true, { shake: 0.4, sound: false });
    releaseGroup(GROUPS.breach);
    hud?.banner?.('BREACH SQUAD', 'BOTH SERVICE LOCKS');
    say('ASF CMDR VOSS', 'Both locks. Take the watch, leave the arm.');
  }

  function updateLift(tl) {
    const t = TRIGGERS.lift;
    if (tl !== 1 || player.pos.x < t.minX || Math.abs(player.pos.z) > t.halfZ || player.pos.y < CROWN_Y - 0.5) return;
    ending = true;
    setUsePrompt('', false);
    if (!playOutro()) slamDoor('lift', false, { volume: 0.8, shake: 0.35 });
    syncHudObjective();
  }

  /** The crown lift extraction. False when cutscenes are off: the door then just shuts and the level fades out. */
  function playOutro() {
    if (!cutscenes?.canPlay('l3_outro')) return false;
    lines = [];
    lighting?.setBlastLight?.(null, 0);
    outroPlaying = true; // before play(), which already runs the scene's first cues
    if (!cutscenes.play('l3_outro', { onEnd: endOutro, onEvent: onOutroEvent })) outroPlaying = false;
    return outroPlaying;
  }

  function onOutroEvent(id) {
    if (id === 'lift_hold') level.setDoorOpen('lift', true, { immediate: true });
    else if (id === 'storm') level.setPurge(1);
    else if (id === 'lift_slam') level.setDoorOpen('lift', false);
    else if (id === 'lift_drop') level.liftShaft?.launch({ from: 35, to: 2, dur: 2.5 });
    else if (id === 'lift_under') level.liftShaft?.launch({ from: 34, to: 4, dur: 2.7 });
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

  /** Puts back everything the ending cutscene borrowed: the era, the lift well and the door. */
  function clearOutroStaging() {
    if (!outroPlaying) return;
    outroPlaying = false;
    if (timelineNow() !== 1) applyTimeline(1, { renderNow: false });
    level.liftShaft?.stop();
    audio?.setMusicState?.('off', { fade: 1.5 }); // the end card is quiet
    level.setDoorOpen('lift', false, { immediate: true });
    level.setPurge(RELEASE_IDLE);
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

  /** Called every frame a cutscene holds the world still: the car keeps moving in its well. */
  function tickCinematic(dt) {
    if (active && outroPlaying && dt > 0) level.liftShaft?.update(dt);
  }

  function tick(dt, cmd = null) {
    if (!active || !player) return;
    lighting?.setZone(spineZoneFor(player.pos.x));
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
    updateRelease(dt);
    if (ending) {
      updateEnding(dt);
      return;
    }
    if (updateFall(tl)) return;
    updateFooting(dt, tl);

    const { pos } = player;
    switch (currentStep().id) {
      case 'relay_rise':
        updateRise();
        break;
      case 'atrium_cross':
        if (pos.x >= TRIGGERS.atriumCrossed.minX && countAlive(ATRIUM_GROUPS) === 0) advanceStep();
        break;
      case 'shaft_climb':
        // Only on the west landing itself: a jump that clips the height on the way does not count.
        if (pos.y >= TRIGGERS.shaftUpper.minY && player.grounded) advanceStep();
        break;
      case 'shaft_upper':
        if (pos.x >= TRIGGERS.sluice.minX && pos.y >= TRIGGERS.sluice.minY) advanceStep();
        break;
      case 'spillway_enter':
        if (pos.x >= TRIGGERS.spillway.minX) advanceStep();
        break;
      case 'spillway_fight':
        updateSpillway();
        break;
      case 'crown_climb':
        if (pos.x >= TRIGGERS.crown.minX && pos.y >= TRIGGERS.crown.minY) advanceStep();
        break;
      case 'breach':
        updateBreach();
        break;
      case 'crown_lift':
        updateLift(tl);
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
      window.localStorage.setItem(SPINE_CHECKPOINT_KEY, JSON.stringify(lastCheckpoint));
    } catch {
      // Storage can be blocked; the checkpoint still works for this page.
    }
    return { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } };
  }

  function readCheckpoint() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(SPINE_CHECKPOINT_KEY) || 'null');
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
      window.localStorage.removeItem(SPINE_CHECKPOINT_KEY);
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
    lines = [];
    wakeFade = 0;
    dipFade = 0;
    endFade = 0;
    ending = false;
    setUsePrompt('', false);
    dropGroups(ALL_GROUPS);
    pickups?.setGroupActive(ARMOR_GROUP, false);
    pickups?.clearAmmoDrops?.();
    setReleaseState(false);
    level.setSluice(false, { immediate: true });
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
    if (Number.isFinite(target)) return Math.max(0, Math.min(SPINE_STEPS.length - 1, Math.floor(target)));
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
    checkpoint();
    if (renderNow) post?.render(1 / 60);
    return { ok: true, state: getState() };
  }

  /** Debug: finishes the current step as if it had been played. */
  function completeStep({ renderNow = true } = {}) {
    if (!active) return { ok: false, reason: 'Mission is not active', state: getState() };
    const { id } = currentStep();
    if (id === 'crown_release') startRelease();
    else if (stepIndex < SPINE_STEPS.length - 1) {
      if (id === 'relay_rise' || id === 'atrium_cross') dropGroups(ATRIUM_GROUPS);
      if (id === 'spillway_fight') dropGroups(SPILL_GROUPS);
      if (id === 'breach') dropGroups([GROUPS.breach]);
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
    if (ending || id === 'crown_lift') return 'off';
    if (id === 'breach' || (id === 'spillway_fight' && reinforced)) return 'climax';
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
      ambushSprung,
      reinforced,
      breachOut,
      falls,
      remaining: countAlive(ALL_GROUPS),
      doors: Object.fromEntries(Object.keys(DOORS).map((id) => [id, level.isDoorOpen(id)])),
      purge: Number(level.purge.toFixed(3)),
      usePrompt,
      cachesUsed: { ...cachesUsed },
      spokenLines: [...spoken],
      runStats: { ...runStats, seconds: Math.round(runStats.seconds) },
      ending,
      endShown,
      endFade: Number(endFade.toFixed(3)),
      checkpointKey: SPINE_CHECKPOINT_KEY,
      checkpoint: lastCheckpoint ? { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } } : null,
      steps: SPINE_STEPS.map((x) => x.id),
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
