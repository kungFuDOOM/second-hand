/**
 * Mission controller for Level 2, THE SCRUBBER HALLS (geometry in world/scrubber/scrubberLevel.js, plan
 * in world/scrubber/layout.js). Same surface as mission/sealing.js, so main.js and the debug hook can
 * drive either. Four beats:
 *   1. Intake sump: Voss's vanguard, the men who shifted in behind Holt, ambush him in 2650.
 *   2. Bio filter gallery: the catwalk is gone in 2650, so cross the glass walk in 2411 and trip the
 *      auxiliary fan override to unseal the core.
 *   3. Turbine core: two waves across both eras, over the stalled blades (2650) and the ring (2411).
 *   4. Core purge: up the 2411 stair, shift onto the ring, turn the valve, beat the breach squad and
 *      get into Wren's relay airlock.
 */
import { getControlPrompts } from '../core/input.js';
import {
  ALL_GROUPS, CACHES, CONSOLE, CORE, DOORS, ENEMY_SPECS, GROUPS, ORIGIN_X, RING_Y, SPAWNS, TRIGGERS, VALVE, WEAPON_PICKUP, scrubberZoneFor,
} from '../world/scrubber/layout.js';

export const SCRUBBER_CHECKPOINT_KEY = 'sh-scrubber-checkpoint';
/** Radio lines of this mission, for preloading. */
export const SCRUBBER_VOICE_IDS = Object.freeze([
  'l2_wren_intro', 'l2_wren_shift_hint', 'l2_voss_stalker', 'l2_wren_core', 'l2_wren_purge', 'l2_wren_clear',
]);

const MISSION_ID = 'the-scrubber-halls';
const ARMOR_GROUP = 'l2-armor';
const WAKE_FADE_SECONDS = 1.1;
const END_FADE_SECONDS = 1.8;
const FALL_OUT_Y = -5.0; // the water in the gallery shaft and the core pit sits at -5.5
const SLAM_LEAD = 3.35; // the hit in sfx-bulkhead-slam.mp3 is 3.6 s in, so it starts part way
const CACHE_RADIUS = 1.9;
const USE_BUFFER_SECONDS = 0.2; // like the shift's: a press just out of reach or mid shift still counts

// Pacing.
const AMBUSH_SECONDS = 3.2; // the vanguard opens up after this, or once Holt leaves the hatch
const AMBUSH_X = ORIGIN_X + 7.0;
const INTAKE_REINF_ALIVE = 1;
const INTAKE_REINF_SECONDS = 32;
const CORE_REINF_ALIVE = 2;
const CORE_REINF_MIN = 5;
const CORE_REINF_SECONDS = 55;
const PURGE_DOOR_SECONDS = 2.6; // from the valve to the airlock slamming open
const PURGE_FULL_SECONDS = 15;
const PURGE_IDLE = 0.3; // the core keeps venting until Holt is out

const step = (id, label, sectionId, sectionTitle) => Object.freeze({ id, label, sectionId, sectionTitle });
export const SCRUBBER_STEPS = Object.freeze([
  step('intake', 'break the vanguard ambush', 'l2-intake', 'Intake Sump'),
  step('gallery_edge', 'reach the bio gallery', 'l2-gallery', 'Bio Filter Gallery'),
  step('gallery_cross', 'cross the glass walk in 2411', 'l2-gallery', 'Bio Filter Gallery'),
  step('fan_override', 'trip the fan override', 'l2-gallery', 'Bio Filter Gallery'),
  step('core_enter', 'enter the turbine core', 'l2-core', 'Turbine Core'),
  step('core_fight', 'clear the turbine core', 'l2-core', 'Turbine Core'),
  step('core_purge', 'turn the core purge valve', 'l2-purge', 'Core Purge'),
  step('breach', 'beat the breach squad', 'l2-purge', 'Core Purge'),
  step('relay_airlock', "get into Wren's relay airlock", 'l2-purge', 'Core Purge'),
]);
const indexOf = (id) => SCRUBBER_STEPS.findIndex((s) => s.id === id);
const AT = Object.freeze(Object.fromEntries(SCRUBBER_STEPS.map((s, i) => [s.id, i])));
const ALIASES = Object.freeze({
  'l2-intake': 'intake', 'l2-gallery': 'gallery_cross', gallery: 'gallery_cross', 'l2-core': 'core_fight', core: 'core_fight',
  'l2-purge': 'core_purge', purge: 'core_purge', airlock: 'relay_airlock', end: 'relay_airlock',
});

/** Where each step starts when it is loaded instead of walked into, and in which era. */
const STEP_START = Object.freeze({
  intake: [SPAWNS.intake, 1],
  gallery_edge: [SPAWNS.gallery, 1],
  gallery_cross: [SPAWNS.gallery, 1],
  fan_override: [SPAWNS.galleryEast, 0],
  core_enter: [SPAWNS.coreDoor, 0],
  core_fight: [SPAWNS.core, 1],
  core_purge: [SPAWNS.core, 0],
  breach: [SPAWNS.ringEast, 1],
  relay_airlock: [SPAWNS.coreEast, 1],
});
/** Steps that save, with their checkpoint number. */
const CHECKPOINTS = Object.freeze({ intake: 0, gallery_cross: 1, fan_override: 2, core_enter: 3, core_fight: 4, core_purge: 5, breach: 6, relay_airlock: 7 });

const CALLOUTS = Object.freeze({
  intake: { banner: ['THE SCRUBBER HALLS', 'INTAKE SUMP, MERROW ARC 2650'] },
  gallery_edge: { banner: ['INTAKE CLEAR', 'BIO FILTER GALLERY'] },
  gallery_cross: {
    banner: ['CATWALK DOWN', 'SHIFT TO 2411'],
    radio: ['CONTROL', "Catwalk's gone in your time. Shift to THEN. The 2411 glass gallery is still standing.", 'l2_wren_shift_hint'],
  },
  fan_override: { radio: ['CONTROL', 'The override is on the north wall, under the window bays. It only has power in 2411.'] },
  core_enter: { banner: ['CORE UNSEALED', 'TURBINE CORE'] },
  core_fight: { banner: ['TURBINE CORE', 'VOSS HAS THE HIGH GROUND'] },
  core_purge: {
    banner: ['CORE CLEAR', 'PURGE THE STACK'],
    radio: ['CONTROL', 'Hit the purge valve! Blow the stack pressure and clear the airlock!', 'l2_wren_purge'],
  },
  breach: { banner: ['CORE PURGE', 'PRESSURE RELEASED'] },
  relay_airlock: {
    banner: ['BREACH BROKEN', 'RELAY AIRLOCK OPEN'],
    radio: ['CONTROL', "Airlock's open. Get inside, Holt. We're moving to the Spine.", 'l2_wren_clear'],
  },
});

const cloneSpawn = (sp) => ({ x: Number(sp.x) || 0, y: Number(sp.y) || 0, z: Number(sp.z) || 0, yaw: Number(sp.yaw) || 0, pitch: Number(sp.pitch) || 0 });

export function createScrubberMission({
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
  let endFade = 0;
  let ending = false;
  let endShown = false;
  let outroPlaying = false; // the ending cutscene has the level's set pieces
  let reinforced = false; // the second group of the current fight is out
  let ambushSprung = false;
  let purgeAge = -1; // seconds since the valve turned, -1 before
  let breachOut = false;
  let rumbleAt = 0;
  let usePrompt = '';
  let useBuffer = 0; // seconds a USE press is still good for
  let lines = []; // radio lines waiting for their moment: { at, speaker, text, voice }
  const spoken = new Set(); // voices play once per run; a respawn only repeats the text
  const cachesUsed = {};
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0 };
  const alarmPos = { x: CORE.x, y: 8.2, z: 0 };
  const corePos = { x: CORE.x, y: -1, z: 0 };

  const currentStep = () => SCRUBBER_STEPS[stepIndex];
  const timelineNow = () => (getTimeline ? getTimeline() : 1);
  const doorPos = (id) => ({ x: DOORS[id].x, y: 1.7, z: 0 });

  function countAlive(groupIds, timeline = null) {
    let alive = 0;
    for (const e of enemies?.enemies ?? []) {
      if (!e.active || e.state === 'DEAD' || !groupIds.includes(e.groupId)) continue;
      if (timeline === null || e.timeline === timeline) alive += 1;
    }
    return alive;
  }
  const INTAKE_GROUPS = [GROUPS.intakeA, GROUPS.intakeB];
  const GALLERY_GROUPS = [GROUPS.galleryThen, GROUPS.galleryNow];
  const CORE_GROUPS = [GROUPS.coreA, GROUPS.coreB];

  // --- HUD ------------------------------------------------------------------------------------------
  const split = (groups) => `${countAlive(groups, 0)} in 2411, ${countAlive(groups, 1)} in 2650`;
  const onRing = () => player.pos.y > RING_Y - 0.6;

  function getObjectiveLine() {
    if (!active) return '';
    switch (currentStep().id) {
      case 'intake':
        return `Break the vanguard (${countAlive(INTAKE_GROUPS)} left). Use the drums and the side decks.`;
      case 'gallery_edge':
        return 'The way is open. Go through to the bio gallery.';
      case 'gallery_cross':
        return timelineNow() === 0
          ? `Cross the glass walk. ASF: ${split(GALLERY_GROUPS)}.`
          : 'The catwalk is gone in 2650. Shift and cross in 2411.';
      case 'fan_override':
        return timelineNow() === 0 ? 'Trip the fan override on the north wall.' : 'The override is dead in 2650. Shift to 2411.';
      case 'core_enter':
        return 'The core is unsealed. Go in.';
      case 'core_fight':
        return `Clear the turbine core. ASF: ${split(CORE_GROUPS)}.`;
      case 'core_purge':
        if (!onRing()) return timelineNow() === 0 ? 'Climb the stair to the upper ring.' : 'The stair up to the ring only stands in 2411. Shift.';
        return timelineNow() === 0 ? 'Go round to the east side and shift. The valve works in 2650.' : 'Turn the core purge valve.';
      case 'breach':
        return breachOut ? `Beat the breach squad (${countAlive([GROUPS.breach])} left).` : 'The core is venting. Watch the airlock.';
      case 'relay_airlock':
        return timelineNow() === 1 ? "Get into Wren's relay airlock." : 'The relay airlock is in 2650. Shift.';
      default:
        return '';
    }
  }

  function getWaypoint() {
    switch (currentStep().id) {
      case 'gallery_edge':
        return [TRIGGERS.galleryEdge.minX + 1, 0];
      case 'gallery_cross':
        return [TRIGGERS.galleryCrossed.minX + 1, 0];
      case 'fan_override':
        return [CONSOLE.x, CONSOLE.z];
      case 'core_enter':
        return [TRIGGERS.coreEntered.minX + 1, 0];
      case 'core_purge':
        return onRing() ? [VALVE.x, VALVE.z] : [CORE.stairMinX - 0.6, (CORE.stairMinZ + CORE.stairMaxZ) / 2];
      case 'relay_airlock':
        return [TRIGGERS.airlock.minX + 1, 0];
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
    const line = ending ? '' : getObjectiveLine();
    if (!force && line === shownObjective) return;
    shownObjective = line;
    hud.setMissionActive(true);
    hud.setObjective(line, { kicker: currentStep().sectionTitle.toUpperCase(), visible: Boolean(line) });
    const wp = ending ? null : getWaypoint();
    hud.setWaypoint?.(wp ? wp[0] : NaN, wp ? wp[1] : NaN);
    hud.setProgress?.(stepIndex / (SCRUBBER_STEPS.length - 1), 'THE SCRUBBER HALLS');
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

  // --- Doors, valve and purge -------------------------------------------------------------------------
  /** A bulkhead goes: the sample's hit lands with the door, plus a shake that fades with distance. */
  function slamDoor(id, open, { volume = 0.9, shake = 0.55 } = {}) {
    level.setDoorOpen(id, open);
    const at = doorPos(id);
    if (!audio?.playSting?.('bulkheadSlam', { at, volume, offset: SLAM_LEAD })) audio?.playDoorWarning?.(at);
    const d = Math.hypot(player.pos.x - at.x, player.pos.z - at.z);
    const near = shake * Math.max(0.25, 1 - d / 40);
    cameraRig?.addShakeTrauma?.(near);
    cameraRig?.addShove?.(at, player, near * 0.7);
  }

  function setPurgeState(on, { immediate = false } = {}) {
    purgeAge = on ? (immediate ? PURGE_FULL_SECONDS : 0) : -1;
    level.setPurge(on ? (immediate ? PURGE_IDLE : 1) : 0, { immediate: immediate || !on });
    level.turnValve(on, { immediate: immediate || !on });
    if (!on) lighting?.setBlastLight?.(null, 0);
  }

  /** The valve turns: the core roars, the alarms come up, and the airlock blows open behind it. */
  function startPurge() {
    setPurgeState(true);
    rumbleAt = 0;
    if (!audio?.playSting?.('scrubberPurge', { at: corePos })) audio?.playExplosion?.(corePos, { size: 1.6 });
    cameraRig?.addShakeTrauma?.(0.9);
    enterStep(AT.breach);
  }

  function updatePurge(dt) {
    if (purgeAge < 0) return;
    const before = purgeAge;
    purgeAge += dt;
    if (before < PURGE_FULL_SECONDS && purgeAge >= PURGE_FULL_SECONDS) level.setPurge(PURGE_IDLE);
    const k = level.purge;
    if (k > 0.4 && (rumbleAt -= dt) <= 0) {
      rumbleAt = 0.35;
      cameraRig?.addShakeTrauma?.(0.13 * k);
    }
    // One pooled light swings round the drum wall, red then amber, in time with the alarm lamps.
    if (timelineNow() === 1) {
      const a = purgeAge * 2.4;
      alarmPos.x = CORE.x + Math.cos(a) * 11;
      alarmPos.z = Math.sin(a) * 11;
      const pulse = 0.5 + 0.5 * Math.sin(purgeAge * 7.5);
      lighting?.setBlastLight?.(alarmPos, k * (0.35 + 0.75 * pulse), Math.sin(purgeAge * 2.4) > 0 ? '#ff2a14' : '#ff8a1c');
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
    // The last intake kill opens the gallery, so its bodies stay until Holt has left them behind.
    if (idx >= AT.fan_override) dropGroups(INTAKE_GROUPS);
    if (idx >= AT.core_fight) dropGroups(GALLERY_GROUPS);
    if (stepId === 'intake') {
      reinforced = false;
      ambushSprung = false;
      releaseGroup(GROUPS.intakeA, { alert: false });
    } else if (stepId === 'gallery_cross') {
      releaseGroup(GROUPS.galleryThen, { alert: false }); // on patrol until they see Holt
      releaseGroup(GROUPS.galleryNow, { alert: false });
    } else if (stepId === 'core_fight') {
      reinforced = false;
      releaseGroup(GROUPS.coreA);
    } else if (stepId === 'breach') {
      breachOut = false;
    }
  }

  function applyDoors(stepId, immediate) {
    const idx = AT[stepId];
    const want = {
      gallery: idx >= AT.gallery_edge,
      core: idx === AT.core_enter, // shuts behind Holt once he is in
      airlock: idx >= AT.relay_airlock,
    };
    for (const [id, open] of Object.entries(want)) {
      if (level.isDoorOpen(id) === open) {
        if (immediate) level.setDoorOpen(id, open, { immediate });
        continue;
      }
      if (immediate) level.setDoorOpen(id, open, { immediate });
      else slamDoor(id, open, id === 'gallery' ? { volume: 0.55, shake: 0.3 } : undefined);
    }
  }

  function enterStep(nextIndex, { load = false, fromCheckpoint = false } = {}) {
    stepIndex = Math.max(0, Math.min(SCRUBBER_STEPS.length - 1, nextIndex));
    const { id } = currentStep();
    const rebuild = load || fromCheckpoint;
    stepTime = 0;
    useBuffer = 0;
    ending = false;
    endShown = false;
    endFade = 0;
    if (rebuild) {
      lines = [];
      const [spawn, timeline] = STEP_START[id];
      const sp = fromCheckpoint && lastCheckpoint ? lastCheckpoint.spawn : spawn;
      // Doors first, so the teleport lands in the finished collision world.
      applyDoors(id, true);
      setPurgeState(AT[id] >= AT.breach, { immediate: true });
      applyTimeline(fromCheckpoint && lastCheckpoint ? lastCheckpoint.timeline : timeline, { renderNow: false });
      player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
      cameraRig?.snap(player);
      lighting?.setZone(scrubberZoneFor(player.pos.x));
      lighting?.invalidateShadows?.();
      resetSupplies();
    } else {
      applyDoors(id, false);
    }
    applyEnemies(id, rebuild);
    // A breach that is loaded instead of played has no valve turn to wait for.
    if (id === 'breach' && rebuild) purgeAge = PURGE_DOOR_SECONDS - 1.2;

    if (id in CHECKPOINTS && !fromCheckpoint) checkpoint();
    if (id === 'intake') wakeFade = 1;
    showCallout(id);
    if (id === 'intake') {
      say('CONTROL', "Welcome to the Scrubber Halls, Holt. Main lock's dead in NOW. Push through the bio-gallery and trip the auxiliary fan override.", 'l2_wren_intro', 0.7);
    } else if (id === 'core_fight') {
      say('ASF CMDR VOSS', 'Two ticks on your Escapement, Holt. My vanguard is already in the turbines.', 'l2_voss_stalker', 0.8);
      say('CONTROL', "That's the Turbine Core. In NOW the blades are stalled. Use them as bridges, and watch the upper ring.", 'l2_wren_core', 6.6);
    }
    syncHudObjective();
    hud?.sync();
    return getState();
  }

  const advanceStep = () => enterStep(stepIndex + 1);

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
    fan_override: { spec: CONSOLE, text: 'to trip the fan override', wrongEra: 'No power in 2650. Shift to 2411.' },
    core_purge: { spec: VALVE, text: 'to turn the purge valve', wrongEra: 'No pressure in 2411. Shift to 2650.' },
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
    if (currentStep().id === 'fan_override') {
      audio?.playLockoutReadyTick?.();
      advanceStep();
    } else if (currentStep().id === 'core_purge') {
      startPurge();
    }
  }

  // --- Per step logic --------------------------------------------------------------------------------------
  function updateIntake() {
    if (!ambushSprung && (stepTime >= AMBUSH_SECONDS || player.pos.x > AMBUSH_X)) {
      ambushSprung = true;
      for (const e of enemies?.enemies ?? []) if (e.groupId === GROUPS.intakeA && e.active && e.state === 'IDLE') e.alertToward(player.pos);
      say('ASF', 'There he is. Vanguard, take him.');
    }
    if (!ambushSprung) return;
    if (!reinforced && (countAlive([GROUPS.intakeA]) <= INTAKE_REINF_ALIVE || stepTime >= INTAKE_REINF_SECONDS)) {
      reinforced = true;
      releaseGroup(GROUPS.intakeB);
      say('ASF', 'Second team, up both sides.');
      syncHudObjective();
    }
    if (reinforced && countAlive(INTAKE_GROUPS) === 0) advanceStep();
  }

  function updateCore() {
    if (!reinforced && stepTime >= CORE_REINF_MIN && (countAlive([GROUPS.coreA]) <= CORE_REINF_ALIVE || stepTime >= CORE_REINF_SECONDS)) {
      reinforced = true;
      releaseGroup(GROUPS.coreB);
      hud?.banner?.('HEAVY ARMOR', 'ONE IN EACH ERA');
      say('ASF', 'Heavies in. Pin him from both sides of the clock.');
      syncHudObjective();
    }
    if (reinforced && countAlive(CORE_GROUPS) === 0) advanceStep();
  }

  function updateBreach() {
    if (!breachOut) {
      if (purgeAge < PURGE_DOOR_SECONDS) return;
      breachOut = true;
      slamDoor('airlock', true, { volume: 1, shake: 0.8 });
      releaseGroup(GROUPS.breach);
      hud?.banner?.('BREACH SQUAD', 'COMING OUT OF THE AIRLOCK');
      say('ASF', 'Airlock is open. Breach squad, go, go.');
      syncHudObjective();
      return;
    }
    if (countAlive([GROUPS.breach]) === 0) advanceStep();
  }

  function updateAirlock(tl) {
    const t = TRIGGERS.airlock;
    if (tl !== 1 || player.pos.x < t.minX || Math.abs(player.pos.z) > t.halfZ || player.pos.y > 1.5) return;
    ending = true;
    if (!playOutro()) slamDoor('airlock', false, { volume: 0.8, shake: 0.35 });
    syncHudObjective();
  }

  /** The relay airlock ascent. False when cutscenes are off: the door then just shuts and the level fades out. */
  function playOutro() {
    if (!cutscenes?.canPlay('l2_outro')) return false;
    lines = [];
    lighting?.setBlastLight?.(null, 0);
    outroPlaying = true; // before play(), which already runs the scene's first cues
    if (!cutscenes.play('l2_outro', { onEnd: endOutro, onEvent: onOutroEvent })) outroPlaying = false;
    return outroPlaying;
  }

  function onOutroEvent(id) {
    if (id === 'airlock_hold') level.setDoorOpen('airlock', true, { immediate: true });
    else if (id === 'airlock_slam') level.setDoorOpen('airlock', false);
    else if (id === 'flash_then') applyTimeline(0, { renderNow: false });
    else if (id === 'flash_now') applyTimeline(1, { renderNow: false });
    else if (id === 'lift_launch') level.liftShaft?.launch({ from: 1.4, to: 38, dur: 3.3 });
    else if (id === 'lift_arrive') level.liftShaft?.launch({ from: 2, to: 36, dur: 3.6 });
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
    level.setDoorOpen('airlock', false, { immediate: true });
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
    lighting?.setZone(scrubberZoneFor(player.pos.x));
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

    const due = lines.filter((l) => clock >= l.at);
    if (due.length) {
      lines = lines.filter((l) => clock < l.at);
      for (const l of due) say(l.speaker, l.text, l.voice);
    }
    updatePurge(dt);
    if (ending) {
      updateEnding(dt);
      return;
    }

    const { id } = currentStep();
    if (id === 'intake') updateIntake();
    else if (id === 'gallery_edge') {
      if (player.pos.x >= TRIGGERS.galleryEdge.minX) advanceStep();
    } else if (id === 'gallery_cross') {
      if (player.pos.x >= TRIGGERS.galleryCrossed.minX) advanceStep();
    } else if (id === 'core_enter') {
      if (player.pos.x >= TRIGGERS.coreEntered.minX) advanceStep();
    } else if (id === 'core_fight') updateCore();
    else if (id === 'breach') updateBreach();
    else if (id === 'relay_airlock') updateAirlock(tl);

    updateUse(tl);
    useBuffer = Math.max(0, useBuffer - dt);
    updateCaches(tl);
    // The objective names the era, the ring and the head count, so it follows them.
    const device = input ? input.activeDevice : 'kbm';
    syncHudObjective(device !== lastDevice);
    lastDevice = device;
    // The shaft and the pit have no floor in 2650: a fall kills.
    if (player.pos.y < FALL_OUT_Y) player.applyDamage?.(10000, { sourceId: 'fall', timeline: tl });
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
      window.sessionStorage.setItem(SCRUBBER_CHECKPOINT_KEY, JSON.stringify(lastCheckpoint));
    } catch {
      // Storage can be blocked; the checkpoint still works for this page.
    }
    return { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } };
  }

  function readCheckpoint() {
    try {
      const raw = JSON.parse(window.sessionStorage.getItem(SCRUBBER_CHECKPOINT_KEY) || 'null');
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
      window.sessionStorage.removeItem(SCRUBBER_CHECKPOINT_KEY);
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
    endFade = 0;
    ending = false;
    setUsePrompt('', false);
    dropGroups(ALL_GROUPS);
    pickups?.setGroupActive(ARMOR_GROUP, false);
    pickups?.clearAmmoDrops?.();
    setPurgeState(false);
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
    if (Number.isFinite(target)) return Math.max(0, Math.min(SCRUBBER_STEPS.length - 1, Math.floor(target)));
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
    if (id === 'core_purge') startPurge();
    else if (stepIndex < SCRUBBER_STEPS.length - 1) {
      if (id === 'intake') dropGroups(INTAKE_GROUPS);
      if (id === 'core_fight') dropGroups(CORE_GROUPS);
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
    if (ending || id === 'relay_airlock') return 'off';
    if (id === 'breach' || (id === 'core_fight' && reinforced)) return 'climax';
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
      checkpointKey: SCRUBBER_CHECKPOINT_KEY,
      checkpoint: lastCheckpoint ? { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } } : null,
      steps: SCRUBBER_STEPS.map((x) => x.id),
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
      return active ? Math.max(wakeFade, endFade) : 0;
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
