/**
 * Mission controller for Level 10, OPEN DOOR (geometry in world/opendoor, radio script in opendoorLines.js, scenes in
 * cinematics/opendoorScenes.js). Three tiers down, then the door: he holds the shift button and both cities stand in the
 * same place while four hundred people walk through. He fights his old company and Colonel Garrick with it held. And then
 * he lets go, when he chooses to, and the cuff is spent.
 *
 * The families move by held time alone, so the door and the level go together and nobody can run out of either through no
 * fault of their own. A slip that is not caught, or a death, goes back to the last group that was through, with the door
 * shut and nobody shooting until he presses again. Every fight here can be finished with any gun, and with none.
 */
import { getControlPrompts } from '../core/input.js';
import { L10_COLLISION, L10_INTRO, LIVE_SCENES, collisionCamera } from '../cinematics/opendoorScenes.js';
import { createGarrickBodies, createGarrickFight } from '../combat/garrickFight.js';
import { createDoorRules, isLiveDoor } from '../world/opendoor/doorRules.js';
import { ALL_GROUPS, ENEMY_SPECS, GARRICK_IDS, GARRICK_ROLE, GROUPS, LINKS } from '../world/opendoor/encounters.js';
import {
  CACHES, DOORS, GALLERY, GATES, GUN, LOUDSPEAKER, NOW, ORIGIN_X, PATH, PIT, SAFE_LAWN, SPAWNS, THEN, X,
  floorAt, isOpendoorX, onRoughGround, opendoorZoneFor, padBehind, roomAt, roomBounds,
} from '../world/opendoor/layout.js';
import { createPeople } from '../world/opendoor/people.js';
import { OPENDOOR_LINES, OPENDOOR_VOICE_IDS, barkSpeaker, pickOpendoorBark } from './opendoorLines.js';
import { createRadioQueue } from './radioQueue.js';
import { RADIO } from './transitLines.js';

export { OPENDOOR_VOICE_IDS };
export const OPENDOOR_CHECKPOINT_KEY = 'sh-opendoor-checkpoint';
const MISSION_ID = 'opendoor';
const ARMOR_GROUP = 'l10-armor';
const CACHE_RADIUS = 1.9;
const USE_BUFFER_SECONDS = 0.2;
const BODY = Object.freeze({ radius: 0.38, height: 1.8 });

/** Pacing, in seconds unless it says otherwise. */
export const OPENDOOR_PACING = Object.freeze({
  falls: 3, // before the catwalk comes down
  idleTry: 30, // in front of the cut without getting over it counts as one
  secondWave: 40, // the next lot, at the latest
  inesNear: 1.4, // he is with her in 2411: she opens it
  inesAlone: 14, // or she does anyway
  dial: 240,
  floor: 20, // the dial never falls under this before they are through
  slip: 1.5,
  crossing: 175, // held, for the first seven groups
  lastFamily: 36, // held, for the last one
  waves: Object.freeze([1.5, 34, 66]), // after the door is open
  roughWarn: 1.2,
  roughDamage: 8, // a second
  rifles: 3,
  spent: 8, // seconds, or the third press
  presses: 3,
  card: 7, // after Sato has spoken
  dry: 4,
});
const P = OPENDOOR_PACING;
export const PEOPLE = 400;
export const FAMILY_GROUPS = 8;
const GROUP = 1 / FAMILY_GROUPS;
/** How far the first seven groups bring it. */
const CROSSED = 1 - GROUP;

const step = (id, label, sectionId, sectionTitle) => Object.freeze({ id, label, sectionId, sectionTitle });
export const OPENDOOR_STEPS = Object.freeze([
  step('gathering', 'lead them down', 'l10-mouth', 'Underway Mouth'),
  step('tier_one', 'cross the broken tier', 'l10-tier1', 'Tier Minus 4'),
  step('tier_two', 'clear the gun landing', 'l10-tier2', 'Gun Landing'),
  step('tier_three', 'get through the storm drains', 'l10-tier3', 'Storm Drains'),
  step('chamber', 'open the door', 'l10-chamber', 'Dig Nine'),
  step('hold_line', 'hold the door', 'l10-path', 'The Path'),
  step('garrick_one', 'hold the Colonel off', 'l10-path', 'The Path'),
  step('garrick_two', 'break his plates', 'l10-path', 'The Path'),
  step('last_family', 'hold it for the last family', 'l10-path', 'The Path'),
  step('let_go', 'let go', 'l10-path', 'The Path'),
  step('dead_click', 'listen', 'l10-park', 'Riverside Park'),
]);
const LAST = OPENDOOR_STEPS.length - 1;
const AT = Object.freeze(Object.fromEntries(OPENDOOR_STEPS.map((s, i) => [s.id, i])));
const indexOf = (id) => AT[id] ?? -1;
const ALIASES = Object.freeze({
  start: 'gathering', tier1: 'tier_one', tier2: 'tier_two', tier3: 'tier_three', palisade: 'tier_two', drains: 'tier_three', door: 'chamber', hold: 'hold_line',
  garrick: 'garrick_one', plates: 'garrick_two', family: 'last_family', release: 'let_go', click: 'dead_click', end: 'dead_click',
});
/** What the door has behind it when a step of the second act is loaded and not played into. */
export const DOOR_START = Object.freeze({
  chamber: Object.freeze({ held: 0, cross: 0 }), hold_line: Object.freeze({ held: 30, cross: 0 }), garrick_one: Object.freeze({ held: 130, cross: 0.5 }),
  garrick_two: Object.freeze({ held: 160, cross: 0.625 }), last_family: Object.freeze({ held: 205, cross: CROSSED }), let_go: Object.freeze({ held: 220, cross: 1 }),
});
export const STEP_START = Object.freeze(Object.fromEntries(OPENDOOR_STEPS.map((s) => [s.id, Object.freeze([SPAWNS[s.id], s.id === 'dead_click' ? THEN : NOW])])));

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const cloneSpawn = (sp) => ({ x: Number(sp.x) || 0, y: Number(sp.y) || 0, z: Number(sp.z) || 0, yaw: Number(sp.yaw) || 0, pitch: Number(sp.pitch) || 0 });
/** "Press Q to SHIFT" says which key; the word for holding it is made from that. */
export const holdKey = (shiftHint) => /(?:Press|Tap|Hold)\s+(\S+)/.exec(shiftHint ?? '')?.[1] ?? 'SHIFT';
const SCENE_LINES = Object.fromEntries(
  Object.values(LIVE_SCENES).flatMap((s) => s.subtitles.map((q) => [q.voice, Object.freeze({ speaker: q.speaker, text: q.text, priority: RADIO.call })])),
);

export function createOpendoorMission({
  level, player, cameraRig, weapon, enemies, pickups = null, shift, hud, lighting, post, time, audio, events, input,
  applyTimeline, getTimeline, getCollision, onComplete = null, cutscenes = null,
  shiftModes = null, eraGhost = null, createPairs = null, cast = null, sound = null, particles = null, glass = null, viewmodel = null, vmScene = null, settings = null,
  random = Math.random,
}) {
  // Registered once, dormant until the mission runs, so nothing is built or compiled mid level. The Colonel's role first.
  const fight = createGarrickFight({ emit: onGarrick, random });
  const families = Array.from({ length: 48 }, (_, i) => ({ x: X(PATH.x0 + 1 + i * 2.1), z: PATH.lane }));
  const nobody = [];
  const garrick = createGarrickBodies({
    enemies, events, player, fight, role: GARRICK_ROLE, group: GROUPS.garrick, ids: GARRICK_IDS,
    bounds: { minX: X(PATH.x0 + 4), maxX: X(PATH.x1 - 4) }, people: () => (crossing() ? families : nobody),
  });
  for (const id of ALL_GROUPS) enemies?.spawnGroup(id, ENEMY_SPECS[id] ?? [], { active: false });
  pickups?.addGroup(ARMOR_GROUP, level.armorSpecs, { active: false });

  const radio = createRadioQueue({ lines: { ...OPENDOOR_LINES, ...SCENE_LINES }, hud, audio });
  const pairs = createPairs?.({ enemies, weapon, events, windowSeconds: 0.5 }) ?? null;
  const people = createPeople({ cast, enemies });
  const toggles = () => settings?.state?.holdToKeepOpen !== false;
  // The game's own shift modes, or the plain counting of this level where a build has none yet.
  const rules = isLiveDoor(shiftModes) ? null : createDoorRules({ emit: (name, e) => onDoor(name, e), toggles });

  let active = false;
  let stepIndex = 0;
  let stepTime = 0;
  let openTime = 0; // seconds of this step with the door open
  let lastCheckpoint = null;
  let lastDevice = '';
  let dipFade = 0;
  let endFade = 0;
  let ending = false;
  let endShown = false;
  let live = null; // { def, t, said, jolts, tram }: a scene in the player's own eyes
  const seen = new Set();
  let usePrompt = '';
  let useBuffer = 0;
  let dryFor = 0;
  let hintUp = '';
  let barkN = 0;
  let wave = 0;
  let waveAt = 0;
  let cleared = false;
  let falls = 0;
  let tries = 0;
  let idle = 0;
  let hadGun = false;
  let capped = ''; // who holds the speed cap: '', 'intro', 'gun', 'rough', 'door'
  let cross = 0; // of the families, 0 to 1
  let last = 0; // of the last one
  let rough = 0;
  let released = ''; // 'let go', 'ran out'
  let pending = ''; // what the door has just done, for the next tick
  let clicks = 0;
  let spentAt = -1;
  let seam = 0;
  let ines = 0; // gates she has opened
  let inesWait = 0;
  const cachesUsed = {};
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0 };
  const cam = { pos: [0, 0, 0], look: [0, 0, 0] };

  const currentStep = () => OPENDOOR_STEPS[stepIndex];
  const is = (id) => stepIndex === AT[id];
  const act2 = () => stepIndex >= AT.chamber && stepIndex <= AT.let_go;
  const timelineNow = () => (getTimeline ? getTimeline() : NOW);
  const device = () => (input ? input.activeDevice : 'kbm');
  const hints = () => getControlPrompts(device()).hints;
  const key = () => holdKey(hints().shift);
  const door = () => (rules ? rules.door : shiftModes.door);
  const isOpen = () => Boolean(door().open);
  const slipping = () => Boolean(door().slipping || door().waiting);
  const dual = () => Boolean(shiftModes?.isDual) || Boolean(rules?.door.open);
  const eras = () => (dual() ? [THEN, NOW] : [timelineNow()]);
  const crossing = () => active && stepIndex >= AT.hold_line && stepIndex <= AT.last_family;
  const everybody = () => last >= 1;
  const lx = () => player.pos.x - ORIGIN_X;
  const groupsThrough = () => (everybody() ? FAMILY_GROUPS : Math.min(FAMILY_GROUPS - 1, Math.floor(cross / GROUP + 1e-6)));
  const setEra = (tl) => {
    if (timelineNow() !== tl) applyTimeline(tl, { renderNow: false });
  };
  const countAlive = (ids) => {
    let n = 0;
    for (const e of enemies?.enemies ?? []) if (e.active && e.state !== 'DEAD' && ids.includes(e.groupId)) n += 1;
    return n;
  };
  const bark = (kind, options) => {
    barkN += 1;
    return radio.bark(pickOpendoorBark(kind, barkN), { speaker: barkSpeaker(kind), ...options });
  };
  function buzz(k) {
    if (input?.activeDevice === 'touch') input.vibrate?.(Math.round(16 + 24 * k));
    else if (input?.activeDevice === 'gamepad') input.rumble?.(0.6 * k + 0.1, 0.4 * k, 160);
  }
  const shake = (k) => cameraRig?.addShakeTrauma?.(k);
  /** One owner of his speed at a time. While the door is open that is the door, except on rough ground. */
  function cap(who, value = null) {
    if (capped === who) return;
    capped = who;
    player.setSpeedCap?.(value ?? (who === 'door' ? { walk: 3.1, sprint: 3.1, slide: false } : null));
  }

  // --- HUD ------------------------------------------------------------------------------------------------
  /** "Hold Q", with the comfortable ways of doing it. */
  function holdText() {
    if (device() === 'touch') return toggles() ? 'Tap SHIFT once to open it. It stays open.' : 'Hold SHIFT. Keep it down.';
    const how = device() === 'gamepad' ? 'Hold LB' : `Hold ${key()} or the side button of the mouse`;
    return toggles() ? `${how.replace('Hold', 'Press')} once. It stays open.` : `${how}. Keep it down.`;
  }
  function getObjectiveLine() {
    if (!active) return '';
    switch (currentStep().id) {
      case 'gathering':
        return live ? '' : 'Lead them down to Dig Nine.';
      case 'tier_one':
        if (lx() > PIT.x1) return 'Down the stairs to the landing.';
        return level.catwalkOpen ? 'Cross by the catwalk.' : 'Cross the broken tier. Shift in the air.';
      case 'tier_two':
        return cleared ? 'Down to the storm drains.' : wave === 0 ? 'Take the landing.' : 'Clear the gun landing.';
      case 'tier_three':
        if (cleared) return 'Down to the chamber.';
        return ines < GATES.length && wave > ines && !countAlive(ALL_GROUPS) ? 'The way is shut. Look for Ines in 2411.' : 'Get through the storm drains.';
      case 'chamber':
        return live ? '' : isOpen() ? 'The door is open.' : toggles() ? 'Open it, and keep it open.' : 'Press it and keep it pressed.';
      case 'hold_line':
      case 'garrick_one':
      case 'garrick_two':
      case 'last_family':
        if (!isOpen()) return `${holdText()}`;
        if (is('last_family')) return 'Hold it. One more family.';
        return `Hold the door. ${groupsThrough()} of ${FAMILY_GROUPS} groups across.`;
      default:
        return is('let_go') && !isOpen() ? holdText() : ''; // what comes now is his
    }
  }
  function getWaypoint() {
    const x = lx();
    switch (currentStep().id) {
      case 'gathering':
        return [X(50.5), 0];
      case 'tier_one':
        return x < PIT.x1 ? [X(padBehind(x + 4).x1 - 1), 0] : [X(137), 0];
      case 'tier_two':
        return cleared ? [X(213), 0] : hasGun() ? null : [GUN.x, GUN.z];
      case 'tier_three':
        if (cleared) return [X(322), 0];
        return ines < GATES.length ? [X(GATES[ines].x - 2), -1.6] : null;
      case 'chamber':
        return x < 343 ? [X(349), 0] : null;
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
    hud.setWaypoint?.(wp ? wp[0] : NaN, wp ? wp[1] : NaN);
    const line = ending ? '' : getObjectiveLine();
    if (!force && line === shownObjective) return;
    shownObjective = line;
    hud.setMissionActive(true);
    hud.setObjective(line, { kicker: currentStep().sectionTitle.toUpperCase(), visible: Boolean(line) });
  }
  function syncCount() {
    if (crossing()) hud?.setProgress?.(everybody() ? 1 : cross, `${everybody() ? PEOPLE : Math.round(PEOPLE * cross)} / ${PEOPLE} ACROSS`);
    else hud?.setProgress?.(stepIndex / LAST, 'OPEN DOOR');
  }
  function setHint(text, seconds = Infinity) {
    if (text === hintUp) return;
    if (text) hud?.hint?.(text, seconds);
    else if (!usePrompt) hud?.clearHint?.();
    hintUp = seconds === Infinity ? text : '';
  }
  function setUsePrompt(text) {
    if (text === usePrompt) return;
    usePrompt = text;
    input?.setUseAvailable?.(Boolean(text));
    if (text) {
      hud?.hint?.(text, Infinity);
      hintUp = '';
    } else hud?.clearHint?.();
  }

  // --- Places to stand --------------------------------------------------------------------------------------------
  const worldNow = () => getCollision?.() ?? level.collision[timelineNow() === THEN ? 'then' : 'now'];
  const standing = (world, x, y, z) => world.isSafeLanding(x, y, z, BODY.radius, BODY.height, { maxFloorDrop: 0.5 }).ok;
  /** Free floor near (x, z), in the room it is in: rings that grow, then the start of the step. */
  function freeSpot(x, z, world = worldNow()) {
    const room = roomAt(x);
    const b = roomBounds(room);
    const [cx, cz] = [clamp(x, b.minX, b.maxX), clamp(z, b.minZ, b.maxZ)];
    for (let r = 0; r < 14; r += 0.5) {
      const n = r === 0 ? 1 : Math.max(8, Math.round(r * 6));
      for (let i = 0; i < n; i++) {
        const [px, pz] = [cx + Math.cos((i / n) * Math.PI * 2) * r, cz + Math.sin((i / n) * Math.PI * 2) * r];
        if (px < b.minX || px > b.maxX || pz < b.minZ || pz > b.maxZ) continue;
        const y = floorAt(px);
        if (standing(world, px, y + 0.01, pz)) return { x: px, y, z: pz };
      }
    }
    return cloneSpawn(stepIndex >= AT.chamber ? SAFE_LAWN : STEP_START[currentStep().id][0]);
  }
  function putAt(sp, { fade = true } = {}) {
    player.teleport(sp.x, sp.y, sp.z, sp.yaw ?? player.yaw, sp.pitch ?? player.pitch ?? 0, getCollision?.() ?? null);
    player.vel?.set?.(0, 0, 0);
    cameraRig?.snap?.(player);
    if (fade) dipFade = Math.max(dipFade, 0.85);
  }
  function failedTry() {
    tries += 1;
    idle = 0;
    if (tries < P.falls || level.catwalkOpen) return;
    level.setCatwalk(true);
    sound?.shutter?.({ x: X(PIT.x0), y: 13, z: -8 });
    hud?.hint?.('A maintenance catwalk has come down on the left.', 5);
  }
  /** Out of the world, or into the cut: back to the last floor he had, never a restart. */
  function catchFall(dt) {
    const x = lx();
    const overCut = x > PIT.x0 - 1 && x < PIT.x1 + 1;
    if (overCut && player.pos.y < PIT.fall) {
      falls += 1;
      const pad = padBehind(x);
      if (pad.back[1] !== timelineNow() && pad.era !== null) setEra(pad.back[1]);
      putAt({ x: X(pad.back[0]), y: 12, z: 0, yaw: SPAWNS.tier_one.yaw, pitch: 0 });
      shake(0.25);
      failedTry();
    } else if (player.pos.y < floorAt(player.pos.x) - (overCut ? 9 : 2.5)) {
      falls += 1;
      putAt(freeSpot(player.pos.x, player.pos.z));
    } else if (is('tier_one') && x < PIT.x1 && (idle += dt) > P.idleTry) failedTry();
  }

  // --- Live scenes ------------------------------------------------------------------------------------------------------
  function playLive(def) {
    if (seen.has(def.id)) return false;
    seen.add(def.id);
    live = { def, t: 0, said: 0, jolts: 0, tram: false };
    if (def === L10_INTRO) {
      cap('intro', { walk: 2.2, sprint: 2.2, slide: false });
      for (const [who, x, z, yaw, clip] of def.people) people.put(who, who, { x, y: 12, z, yaw, clip, era: NOW });
    } else if (vmScene) vmScene.visible = false;
    return true;
  }
  function endLive() {
    if (!live) return;
    const { def } = live;
    live = null;
    if (def === L10_INTRO) cap('');
    else {
      if (vmScene) vmScene.visible = true;
      level.setCollision?.(isOpen() ? 0.35 : 0);
    }
    setHint('');
    syncHudObjective();
  }
  function tickLive(dt, cmd) {
    if (!live) return;
    const { def } = live;
    live.t += dt;
    if (def === L10_INTRO) {
      if (live.t > 1.5) setHint(live.t < def.free ? `${hints().use} to skip` : '');
      if (live.t >= def.free) cap('');
      if (useBuffer > 0 || lx() > 50) {
        useBuffer = 0;
        endLive();
        return;
      }
    } else {
      while (live.jolts < def.jolts.length && live.t >= def.jolts[live.jolts][0]) {
        const k = def.jolts[live.jolts][1];
        live.jolts += 1;
        shake(k);
        buzz(k);
        sound?.jolt?.(k * 2, { x: X(380), y: 5, z: live.jolts % 2 ? -8 : 8 });
        for (let i = 0; i < 3; i++) particles?.burst?.('dust', { x: X(368 + random() * 40), y: 1 + random() * 6, z: (i % 2 ? 1 : -1) * (6 + random() * 5) }, { timeline: THEN, scale: 2.4 });
      }
      if (!live.tram && live.t >= def.tram) {
        live.tram = true;
        level.runTram?.();
        sound?.tram?.({ x: X(404), y: 2, z: 10 });
      }
      // FIRE, never the shift button: that one is down.
      if (live.t > def.skipAfter && (cmd?.firePressed || cmd?.fire)) live.t = Math.max(live.t, def.dur);
    }
    while (live && live.said < def.subtitles.length && live.t >= def.subtitles[live.said].t) {
      const q = def.subtitles[live.said];
      live.said += 1;
      if (live.t < def.dur) radio.say(q.voice);
    }
    if (live && live.t >= def.dur) {
      endLive();
      if (def === L10_COLLISION && is('chamber') && isOpen()) enterStep(AT.hold_line);
    }
  }
  /** The camera of the collision, after the rig has set its own. Blends out of his eyes and back into them. */
  const _look = { x: 0, y: 0, z: 0 };
  function applyCamera(dt, camera) {
    if (!active || live?.def !== L10_COLLISION || !camera) return;
    const e = camera.matrixWorld?.elements;
    camera.updateMatrixWorld?.();
    const eye = [camera.position.x, camera.position.y, camera.position.z];
    const ahead = e ? [eye[0] - e[8] * 10, eye[1] - e[9] * 10, eye[2] - e[10] * 10] : [eye[0] + 10, eye[1], eye[2]];
    collisionCamera(live.t, eye, ahead, cam);
    camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
    Object.assign(_look, { x: cam.look[0], y: cam.look[1], z: cam.look[2] });
    camera.lookAt(_look.x, _look.y, _look.z);
  }

  // --- Fights of the way down ---------------------------------------------------------------------------------------------
  const entityOf = (id) => (enemies?.enemies ?? []).find((e) => e.id === id) ?? null;
  function release(groupId) {
    enemies?.activateGroup(groupId, { alertPlayer: true, resetBeforeActivate: true });
    for (const [a, b] of LINKS[groupId] ?? []) {
      const [one, two] = [entityOf(a), entityOf(b)];
      if (one && two) pairs?.link(one, two, { onBreak: onLinkBroken });
    }
    bark('company', { delay: 0.6, priority: 2 });
  }
  function onLinkBroken(a, b) {
    if (!active) return;
    for (const e of [a, b]) if (e?.pos) particles?.burst?.('sparks', { x: e.pos.x, y: e.pos.y + 1.3, z: e.pos.z }, { timeline: e.timeline, scale: 1.1 });
    shake(0.12);
  }
  function dropGroups() {
    pairs?.reset?.();
    garrick.leave();
    for (const id of ALL_GROUPS) enemies?.deactivateGroup(id);
  }
  function openDoor(id) {
    if (level.isDoorOpen(id)) return;
    level.setDoorOpen(id, true);
    const d = DOORS.find((q) => q.id === id);
    sound?.shutter?.({ x: X(d.x), y: floorAt(X(d.x)) + 2, z: 0 });
  }
  function nextWave(groupId) {
    release(groupId);
    wave += 1;
    waveAt = stepTime;
    syncHudObjective();
  }
  function updateLanding() {
    if (cleared) return;
    if (wave === 0) {
      if (lx() > 153 || (lx() > 140 && stepTime > 14)) nextWave(GROUPS.landingA);
      return;
    }
    const left = countAlive([GROUPS.landingA, GROUPS.landingB]);
    if (wave === 1) {
      if (stepTime - waveAt > 1.5 && (left <= 1 || stepTime - waveAt > P.secondWave)) nextWave(GROUPS.landingB);
      return;
    }
    if (left > 0) return;
    cleared = true;
    openDoor('landing');
    bark('rear', { delay: 0.6, priority: 2 });
    syncHudObjective();
  }
  const DRAINS = [GROUPS.drainA, GROUPS.drainB, GROUPS.drainC];
  const DRAIN_X = [231, 261, 293];
  function updateDrains(dt) {
    if (cleared) return;
    if (wave < 3 && wave <= ines && lx() > DRAIN_X[wave]) {
      nextWave(DRAINS[wave]);
      return;
    }
    if (wave === 0 || countAlive(DRAINS) > 0) return;
    if (wave === 3) {
      cleared = true;
      openDoor('tier3');
      syncHudObjective();
      return;
    }
    if (wave <= ines) return;
    // Ines, in 2411. He only has to be there with her; if he does not come, she gets to it by herself.
    const g = GATES[ines];
    if (!people.has('ines')) {
      people.put('ines', 'ines', { x: g.ines[0], y: 4, z: g.ines[1], yaw: Math.PI / 2, era: THEN });
      if (ines === 0) radio.say('l10_ines_gates', { delay: 0.4, at: { x: g.ines[0], y: 5.6, z: g.ines[1] } });
      inesWait = P.inesAlone;
      syncHudObjective();
    }
    const near = timelineNow() === THEN && Math.hypot(player.pos.x - g.ines[0], player.pos.z - g.ines[1]) < 9;
    inesWait = near ? Math.min(inesWait, P.inesNear) - dt : inesWait - dt;
    if (inesWait > 0) return;
    openDoor(g.id);
    particles?.burst?.('dust', { x: X(g.x), y: 4.6, z: 0 }, { timeline: NOW, scale: 2 });
    people.walk('ines', [[X(g.x + 1), 0], [X(g.x + 7), -7]], { leave: true });
    bark('ines', { delay: 0.3, priority: 2 });
    ines += 1;
    syncHudObjective();
  }

  // --- The Palisade-60, lockers ---------------------------------------------------------------------------------------------
  const hasGun = () => Boolean(weapon?.unlocked?.includes?.('palisade'));
  function updateGun() {
    if (hasGun() || Math.hypot(player.pos.x - GUN.x, player.pos.z - GUN.z) > GUN.reach || Math.abs(player.pos.y - GUN.y) > 1.5) return;
    takeGun(true);
    const how = { kbm: 'The minus key or the wheel swaps to it.', gamepad: 'LB or the D-pad swaps to it.', touch: 'SWAP cycles to it.' }[device()] ?? '';
    audio?.playWeaponPickup?.();
    events?.emit('pickup', { id: GUN.id, kind: 'weapon', weapon: 'palisade', name: 'Palisade-60', amount: 1, timeline: timelineNow() });
    hud?.hint?.(`Palisade-60: rounds close by keep them down. ${how}`, 6);
  }
  function takeGun(equip) {
    level.setGunTaken?.(true);
    if (!hasGun()) weapon?.unlock?.('palisade', { equip });
  }
  function resetCaches() {
    for (const c of CACHES) {
      cachesUsed[c.id] = false;
      level.setCacheUsed?.(c.id, false);
    }
  }
  function updateCaches() {
    const { x, y, z } = player.pos;
    const here = eras();
    for (const c of CACHES) {
      if (cachesUsed[c.id] || !here.includes(c.timeline)) continue;
      if (Math.hypot(x - c.x, z - c.z) > CACHE_RADIUS || Math.abs(y - c.y) > 1.3) continue;
      const hurt = player.health < player.maxHealth - 0.5;
      const added = weapon?.restock?.() ?? 0;
      if (added <= 0 && !hurt) continue;
      if (hurt) player.resetHealth();
      cachesUsed[c.id] = true;
      level.setCacheUsed?.(c.id, true);
      audio?.playAmmoPickup?.();
      events?.emit('pickup', { id: `cache-${c.id}`, kind: 'ammo', smg: added, pistol: 0, restock: true, amount: added, timeline: c.timeline });
      hud?.hint?.(hurt ? 'Supply locker: ammunition and first aid.' : 'Supply locker: ammunition topped up.', 2.6);
      hud?.sync();
      return;
    }
  }
  /** An empty gun: four seconds later the lockers are open again, and out of reach of one Okafor throws him a belt. */
  function updateDry(dt) {
    dryFor = weapon?.ammo === 0 && weapon.reserve === 0 ? dryFor + dt : 0;
    if (dryFor < P.dry) return;
    dryFor = 0;
    resetCaches();
    const near = CACHES.some((c) => Math.abs(c.x - player.pos.x) < 20 && Math.abs(c.y - player.pos.y) < 1.5 && eras().includes(c.timeline));
    if (!near || isOpen()) weapon.restock?.();
    hud?.hint?.(near ? 'The supply lockers are open again.' : 'Okafor slides you a bag of magazines.', 4);
    hud?.sync();
  }

  // --- The door ------------------------------------------------------------------------------------------------------------------
  /** Shut, waiting for him, with nobody shooting until he presses. */
  function armDoor(from) {
    const start = { held: 0, cross: 0, ...from };
    cross = clamp(start.cross, 0, 1);
    last = stepIndex > AT.last_family ? 1 : 0;
    rough = openTime = 0;
    pending = '';
    const options = { seconds: P.dial, slipSeconds: P.slip, startAt: start.held, canCommit: everybody, floorSeconds: P.floor };
    if (rules) rules.setMode('door', options);
    else shiftModes.setMode('door', options);
    input?.setShiftHoldMode?.(true);
    level.setCollision?.(0, { immediate: true });
    level.setSlip?.(false);
    placeFamilies();
    if (stepIndex > AT.chamber) setHint(holdText());
  }
  function placeFamilies() {
    level.crowds?.crossing?.setProgress?.(clamp(cross / CROSSED, 0, 1));
    level.crowds?.last?.setProgress?.(last);
  }
  function onDoor(name) {
    if (!active || !act2() && name !== 'deadClick') return;
    if (name === 'deadClick') {
      if (is('dead_click')) pending = 'click';
    } else pending = name;
    if (name === 'doorSlip') {
      // On the same tick: he has to know.
      level.setSlip?.(true);
      glass?.setSlip?.(true);
      if (live?.def === L10_COLLISION) endLive();
      if (is('last_family') || !everybody()) radio.say('l10_sato_slip');
      buzz(0.9);
    }
  }
  function opened() {
    setHint('');
    if (rules) {
      setEra(THEN);
      cap('door');
      shake(0.2);
    }
    capped = 'door';
    level.setDoorOpen('bulkhead', true, { immediate: stepIndex > AT.chamber });
    level.setCrowd?.('crossing', true);
    level.setCollision?.(0.35);
    lighting?.invalidateShadows?.();
    openTime = 0;
    if (is('chamber')) {
      level.setCrowd?.('descent', false);
      if (playLive(L10_COLLISION)) level.setCollision?.(1);
      else enterStep(AT.hold_line);
    } else beginHeld();
    syncHudObjective();
  }
  /** What starts when the door is open in a step of the second act. */
  function beginHeld() {
    wave = 0;
    const saved = lastCheckpoint?.stepId === currentStep().id ? lastCheckpoint.fight : null;
    if (is('garrick_one')) {
      fight.start(saved ?? { phase: 'one' });
      garrick.enter();
      radio.say('l10_garrick_door', { delay: 0.6 });
      radio.say('l10_holt_neither', { delay: 1 });
    } else if (is('garrick_two')) {
      if (fight.phase !== 'two') {
        fight.start({ phase: 'two', broken: saved?.broken ?? 0 });
        garrick.enter();
        garrick.overload();
        radio.say('l10_garrick_both', { delay: 0.5 });
      }
    } else if (is('last_family')) {
      level.setCrowd?.('last', true);
      radio.say('l10_nell_last', { delay: 0.8 });
      people.put('marsh', 'asf', { x: X(361), y: 0, z: -4.4, yaw: 0.3, clip: 'Idle_Gun_Pointing' });
    } else if (is('let_go')) people.drop('marsh');
  }
  function shut() {
    // It closed on him: nobody is hurt, and it starts again at the last group that was through.
    level.setSlip?.(false);
    glass?.setSlip?.(false);
    dipFade = 1;
    if (is('chamber')) {
      dropGroups();
      armDoor(DOOR_START.chamber);
      setHint(holdText());
      setEra(NOW);
      putAt(freeSpot(player.pos.x, player.pos.z));
      cap('');
      level.setCrowd?.('crossing', false);
      level.setCrowd?.('descent', true);
      syncHudObjective();
      return;
    }
    enterStep(stepIndex, { fromCheckpoint: true });
    bark('rear', { delay: 0.8, priority: 2 });
  }
  function updateHeld(dt) {
    const d = door();
    const open = isOpen();
    sound?.set?.({ grind: open ? (live ? 1 : 0.55) + (slipping() ? 0.45 : 0) : 0, hum: open && !slipping() ? 1 : 0, wind: 0, feet: open && crossing() ? 1 : 0 });
    sound?.tick?.(dt, { left: d.left / P.dial });
    if (!open || slipping()) {
      if (rough > 0) rough = 0;
      return;
    }
    openTime += dt;
    if (rules) setEra(THEN); // there every press is a crossing as well
    if (rules && random() < dt * 4) shake(0.08);
    if (random() < dt * (settings?.quality === 'Low' ? 1 : 3)) particles?.burst?.('dust', { x: player.pos.x + (random() - 0.3) * 34, y: 0.3, z: (random() < 0.5 ? -1 : 1) * (PATH.half + random() * 3) }, { timeline: THEN, scale: 1.3 });
    roughGround(dt);
    if (live || !crossing()) return;
    const before = groupsThrough();
    if (is('last_family')) last = Math.min(1, last + dt / P.lastFamily);
    else cross = Math.min(is('hold_line') ? 0.5 : CROSSED, cross + (dt * CROSSED) / P.crossing);
    placeFamilies();
    level.crowds?.crossing?.setPlayer?.(player.pos);
    level.crowds?.last?.setPlayer?.(player.pos);
    syncCount();
    if (groupsThrough() === before) return;
    bark(groupsThrough() % 2 ? 'families' : 'rear', { delay: 0.3, priority: 1 });
    if (!is('last_family')) checkpoint();
  }
  /** Beside the path: slow going that pushes him back, and after a warning it hurts. Never at once. */
  function roughGround(dt) {
    if (!onRoughGround(player.pos.x, player.pos.z) || live) {
      if (rough > 0) {
        rough = 0;
        setHint('');
      }
      if (capped === 'rough') cap('door');
      return;
    }
    if (rough === 0) {
      cap('rough', { walk: 1.7, sprint: 1.7, slide: false });
      setHint('Off the path. Get back on it.');
      shake(0.25);
      buzz(0.5);
    }
    rough += dt;
    const s = Math.sign(player.pos.z);
    if (player.vel) player.vel.z -= s * 9 * dt;
    if (rough > P.roughWarn) player.applyDamage?.(P.roughDamage * dt, null, { source: 'rough', silent: true });
  }
  function updateHoldLine() {
    const list = [GROUPS.lineA, GROUPS.lineB, GROUPS.lineC];
    if (wave < list.length && openTime > P.waves[wave] && countAlive(list) <= 4) nextWave(list[wave]);
    if (cross < 0.5 - 1e-6) return;
    radio.say('l10_sato_half', { delay: 0.4 });
    enterStep(AT.garrick_one);
  }

  // --- The Colonel -----------------------------------------------------------------------------------------------------------------------
  function onGarrick(name, e) {
    if (!active) return;
    const at = garrick.at();
    const here = at ? { x: at.x, y: 1.3, z: at.z } : null;
    if (name === 'telegraph') {
      const to = garrick.arrival();
      sound?.telegraph?.({ ...to, y: 1.4 });
      particles?.burst?.('shift', { ...to }, { timeline: THEN, scale: 0.8 });
      bark('crossing', { priority: 3 });
    } else if (name === 'cross') {
      const to = garrick.cross(e.to);
      sound?.land?.({ ...to, y: 1 });
      particles?.burst?.('shift', { ...to }, { timeline: e.to, scale: 1 });
    } else if (name === 'overload') {
      garrick.overload();
      sound?.overload?.(here);
      if (here) particles?.burst?.('sparks', here, { timeline: THEN, scale: 2 });
      radio.say('l10_garrick_both', { delay: 0.5 });
      shake(0.3);
    } else if (name === 'plate') {
      sound?.plate?.(here);
      if (here) for (const timeline of [THEN, NOW]) particles?.burst?.('debris', here, { timeline, scale: 1 });
      time?.hitStop?.(0.12);
      shake(0.35);
      buzz(0.8);
      if (e.left > 0) {
        hud?.hint?.(`${e.left} ${e.left === 1 ? 'plate' : 'plates'} left.`, 2);
        checkpoint();
      }
    } else if (name === 'down') {
      garrick.down();
      enemies?.deactivateGroup(GROUPS.duel);
      radio.say('l10_garrick_down', { delay: 1 });
      const b = garrick.at();
      if (!b) return;
      for (const [id, s] of [['drag1', -0.8], ['drag2', 0.8]]) {
        people.put(id, 'asf', { x: Math.max(X(367), b.x - 9), y: 0, z: b.z + s, yaw: Math.PI / 2 });
        people.walk(id, [[b.x - 0.5, b.z + s], [X(366), -3 + s]], { speed: 2.2 });
      }
    }
  }
  function updateGarrick(dt) {
    if (isOpen() && !slipping() && !live) fight.tick(dt);
    garrick.tick(dt, { dragTo: { x: X(367.4), z: -3 } });
    if (is('garrick_one') && fight.phase === 'two') enterStep(AT.garrick_two);
    if (!is('garrick_two')) return;
    if (wave === 0 && openTime > 6) {
      wave = 1;
      release(GROUPS.duel);
    }
    if (fight.phase === 'down' && cross >= CROSSED - 1e-6) enterStep(AT.last_family);
  }

  // --- The last family, and letting go --------------------------------------------------------------------------------------------------------
  function updateLastFamily() {
    if (openTime > 4 && !radio.spoken.has('l10_marsh_quick') && people.has('marsh')) {
      people.play('marsh', 'Idle_Gun'); // the rifle goes down
      people.face('marsh', X(366), 2.6);
      radio.say('l10_marsh_quick', { at: { x: X(361), y: 1.6, z: -4.4 } });
    }
    if (openTime > 12 && people.has('marsh') && !people.at('marsh').route) people.walk('marsh', [[X(352), -6], [X(341), -8]], { leave: true });
    if (everybody()) enterStep(AT.let_go);
  }
  function updateLetGo() {
    if (!isOpen()) return;
    if (wave === 0 && openTime > P.rifles) {
      wave = 1;
      release(GROUPS.rifles);
      radio.say('l10_okafor_rifles');
      radio.say('l10_wren_doors', { delay: 3 });
    }
  }
  /** The seam shuts. He is in 2411, on his feet, somewhere free, whatever he stood on a tick ago. */
  function letGo(soft) {
    released = soft ? 'ran out' : 'let go';
    const from = { x: player.pos.x, z: player.pos.z };
    const colonel = { x: clamp(from.x - Math.sin(player.yaw) * 6, X(368), X(460)), z: clamp(from.z - Math.cos(player.yaw) * 6, -4, 4) };
    enterStep(AT.dead_click, { soft });
    setEra(THEN);
    const world = level.collision.then;
    const { x, y, z } = player.pos;
    if (!Number.isFinite(x + y + z) || world.testOverlap(x, y + 0.3, z, BODY.radius * 0.7, 0.6) || !standing(world, x, Math.max(0, y) + 0.01, z)) putAt(freeSpot(from.x, from.z, world), { fade: false });
    // Through what is left of it: the Colonel on his feet. He reaches for his tether, and does not follow.
    seam = soft ? 3.4 : 2.6;
    people.put('colonel', 'garrick', { x: colonel.x, y: 0, z: colonel.z, yaw: Math.atan2(player.pos.x - colonel.x, player.pos.z - colonel.z), era: null });
    eraGhost?.setAmount?.(0.7);
  }
  function tickSeam(dt) {
    if (seam <= 0) return;
    seam = Math.max(0, seam - dt);
    eraGhost?.setAmount?.(seam > 0 ? 0.7 * Math.min(1, seam / 2) : null);
    if (seam === 0) people.drop('colonel');
  }
  function updateClick(dt) {
    if (rules) setEra(THEN); // there a quick press is kept and crosses a moment later
    sound?.set?.({ grind: 0, hum: 0, wind: 1, feet: 0 });
    sound?.tick?.(dt);
    tickSeam(dt);
    // The ring comes back once, all the way round, and goes out again. It looks as if it might.
    const k = clamp((stepTime - 1.6) / 1.2, 0, 1) * clamp((4.4 - stepTime) / 1, 0, 1);
    if (stepTime > 1.6 && stepTime < 4.5 && clicks === 0) viewmodel?.setDial?.({ ring: k, sweep: 0, dead: false });
    else if (stepTime >= 1.6) viewmodel?.setDial?.({ ring: 0, sweep: 0, dead: true });
    if (stepTime > 3 && clicks === 0 && spentAt < 0) setHint(`${hints().shift}`);
    if (spentAt < 0) {
      if (clicks < P.presses && stepTime < P.spent) return;
      spentAt = stepTime;
      setHint('');
      radio.say(released === 'ran out' ? 'l10_sato_spent_alt' : 'l10_sato_spent', { delay: 0.6 });
      return;
    }
    if (stepTime - spentAt < P.card) return;
    ending = true;
    syncHudObjective();
  }
  function click() {
    clicks += 1;
    setHint('');
    if (!rules) return;
    sound?.click?.();
    setEra(THEN); // a build without the mode would have crossed
  }

  // --- Steps ---------------------------------------------------------------------------------------------------------------------------------
  const CALLOUTS = {
    gathering: { banner: ['OPEN DOOR', 'UNDERWAY MOUTH'] },
    tier_one: { banner: ['TIER MINUS 4', 'SHIFT IN THE AIR'], radio: [['l10_wren_descent', 0.8], ['l10_okafor_rear', 9]] },
    tier_two: { banner: ['GUN LANDING', 'FOURTH COMPANY'], radio: [['l10_wren_palisade', 0.6], ['l10_hart_pa', 11]] },
    tier_three: { banner: ['STORM DRAINS', 'TWO GATES'], radio: [['l10_brandt_behind', 1]] },
    chamber: { banner: ['DIG NINE', 'WHERE IT WAS FOUND'], radio: [['l10_sato_hold', 1]] },
  };
  function enterStep(nextIndex, { load = false, fromCheckpoint = false, soft = false } = {}) {
    stepIndex = clamp(nextIndex, 0, LAST);
    const { id } = currentStep();
    const rebuild = load || fromCheckpoint;
    const saved = fromCheckpoint && lastCheckpoint?.stepId === id ? lastCheckpoint : null;
    stepTime = waveAt = openTime = 0;
    useBuffer = 0;
    wave = 0;
    cleared = false;
    idle = 0;
    ending = endShown = false;
    endFade = 0;
    if (rebuild) {
      radio.clear();
      if (live) endLive();
      live = null;
      dropGroups();
      fight.stop();
      people.clear();
      seam = 0;
      eraGhost?.setAmount?.(null);
      glass?.clear?.();
      level.setSlip?.(false);
      hintUp = '';
      setUsePrompt('');
      dryFor = rough = 0;
      cap('');
      ines = stepIndex > AT.tier_three ? GATES.length : 0;
      const doneAt = { landing: AT.tier_two, drain1: AT.tier_three, drain2: AT.tier_three, tier3: AT.tier_three, bulkhead: AT.chamber };
      for (const d of DOORS) level.setDoorOpen(d.id, stepIndex > doneAt[d.id], { immediate: true });
      if (!fromCheckpoint) tries = 0;
      level.setCatwalk(tries >= P.falls, { immediate: true });
      if (stepIndex > AT.tier_two) takeGun(false);
      else if (!hadGun && !(fromCheckpoint && hasGun())) {
        weapon?.lock?.('palisade');
        level.setGunTaken?.(false);
      } else level.setGunTaken?.(hasGun());
      const [spawn, timeline] = STEP_START[id];
      const sp = saved?.spawn ?? spawn;
      if (rules) rules.setMode('tap');
      shiftModes?.reset?.();
      applyTimeline(saved?.timeline ?? timeline, { renderNow: false });
      player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
      cameraRig?.snap?.(player);
      lighting?.setZone?.(opendoorZoneFor(player.pos.x));
      lighting?.invalidateShadows?.();
      resetCaches();
      pickups?.clearAmmoDrops?.();
      pickups?.setGroupActive('merrow', false);
      pickups?.resetGroup(ARMOR_GROUP, { active: true });
      level.setCrowd?.('descent', stepIndex <= AT.chamber);
      level.setCrowd?.('crossing', stepIndex > AT.chamber);
      level.setCrowd?.('last', stepIndex >= AT.last_family);
    }
    if (stepIndex < AT.chamber) {
      if (shiftModes?.mode !== 'overlap') shiftModes?.setMode?.('overlap');
      input?.setShiftHoldMode?.(true);
      level.setCollision?.(0, { immediate: true });
    } else if (act2()) {
      if (rebuild || is('chamber')) armDoor(saved ? { held: saved.held, cross: saved.cross } : DOOR_START[id]);
      else beginHeld(); // the door stays open from one step to the next
    } else becomeQuiet({ load: rebuild, soft });
    if (rebuild) followDown();
    if (!fromCheckpoint) checkpoint(); // the last step as well: what he let go of stays let go
    const c = CALLOUTS[id];
    if (c?.banner) hud?.banner?.(c.banner[0], c.banner[1]);
    for (const [line, delay] of c?.radio ?? []) radio.say(line, { delay, ...(line === 'l10_hart_pa' ? { at: LOUDSPEAKER } : {}) });
    syncHudObjective();
    syncCount();
    hud?.sync();
    return getState();
  }
  /** After the release: nobody, nothing, the river. */
  function becomeQuiet({ load, soft }) {
    clicks = 0;
    spentAt = -1;
    last = cross = 1;
    if (load) released = soft ? 'ran out' : 'let go';
    dropGroups();
    fight.stop();
    people.clear();
    radio.clear();
    glass?.clear?.();
    cap('');
    setHint('');
    level.setSlip?.(false);
    level.setCollision?.(0, { immediate: true });
    level.setCrowd?.('last', true);
    placeFamilies();
    pickups?.setGroupActive(ARMOR_GROUP, false);
    audio?.setMusicState?.('off', { fade: 0.1 });
    if (rules) rules.setMode('dead');
    else shiftModes.setMode('dead');
    input?.setShiftHoldMode?.(false);
    lighting?.invalidateShadows?.();
  }
  /** The line behind him on the way down, never nearer than a few metres. */
  function followDown() {
    const c = level.crowds?.descent;
    if (!c || stepIndex > AT.chamber) return;
    const head = lx() < GALLERY.x0 ? 0 : clamp((lx() - GALLERY.x0 - 8) / (GALLERY.x1 - GALLERY.x0), 0, 1);
    c.setProgress?.(head);
    c.setPlayer?.(player.pos);
  }
  const advanceStep = () => enterStep(stepIndex + 1);
  function showEnd() {
    endShown = true;
    onComplete?.({ ...runStats, seconds: Math.round(runStats.seconds) });
  }

  // --- The tick ------------------------------------------------------------------------------------------------------------------------------------------
  function resolvePending() {
    const what = pending;
    pending = '';
    if (what === 'doorOpen') opened();
    else if (what === 'doorRestore') {
      level.setSlip?.(false);
      glass?.setSlip?.(false);
      if (is('chamber')) enterStep(AT.hold_line); // the scene is over, the door is not
    } else if (what === 'doorClosed') shut();
    else if (what === 'doorRelease') letGo(false);
    else if (what === 'doorEmpty') letGo(true);
    else if (what === 'click') click();
  }
  function tick(dt, cmd = null) {
    if (!active || !player) return;
    lighting?.setZone?.(opendoorZoneFor(player.pos.x));
    if (player.dead) {
      if (live) endLive();
      setUsePrompt('');
      glass?.clear?.();
      level.setSlip?.(false);
      if (rules?.door.open) rules.setMode('door', { ...DOOR_START.chamber });
      pending = '';
      sound?.quiet?.();
      return;
    }
    if (rules) rules.tick(dt, cmd);
    if (cmd?.usePressed) useBuffer = USE_BUFFER_SECONDS;
    if (pending) resolvePending();
    glass?.tick?.(dt);
    if (dt <= 0) return;
    stepTime += dt;
    if (!endShown) runStats.seconds += dt;
    if (dipFade > 0) dipFade = Math.max(0, dipFade - dt / 0.9);
    radio.tick(dt);
    people.tick(dt, eras());
    if (ending) {
      if (!endShown && (endFade = Math.min(1, endFade + dt / 1.8)) >= 1) showEnd();
      return;
    }
    tickLive(dt, cmd);
    pairs?.tick?.(dt);
    catchFall(dt);
    updateCaches();
    updateDry(dt);
    // A machine gun at the shoulder is carried, not run with. With the door open he is slow already.
    if (!dual() && (capped === '' || capped === 'gun')) {
      if (weapon?.active === 'palisade' && (player.adsBlend ?? 0) > 0.4) cap('gun', { walk: 4.4, sprint: 4.4, slide: false });
      else cap('');
    }
    if (act2()) updateHeld(dt);
    else if (!is('dead_click')) {
      sound?.set?.({ grind: lx() > PIT.x0 && lx() < PIT.x1 ? 0.12 : 0.03, hum: 0, wind: timelineNow() === THEN ? 0.8 : 0, feet: 0 });
      sound?.tick?.(dt);
      updateGun();
      followDown();
    }
    switch (currentStep().id) {
      case 'gathering':
        if (lx() > 51.4) advanceStep();
        break;
      case 'tier_one':
        if (lx() > 138.6) advanceStep();
        break;
      case 'tier_two':
        updateLanding();
        if (cleared && lx() > 226.8) advanceStep();
        break;
      case 'tier_three':
        updateDrains(dt);
        if (cleared && lx() > 335) advanceStep();
        break;
      case 'chamber':
        followDown();
        if (!isOpen() && !live && stepTime > 2.5) setHint(holdText());
        break;
      case 'hold_line':
        if (isOpen()) updateHoldLine();
        break;
      case 'garrick_one':
      case 'garrick_two':
        updateGarrick(dt);
        break;
      case 'last_family':
        garrick.tick(dt, { dragTo: { x: X(367.4), z: -3 } });
        if (isOpen()) updateLastFamily();
        break;
      case 'let_go':
        updateLetGo();
        break;
      default:
        updateClick(dt);
    }
    useBuffer = Math.max(0, useBuffer - dt);
    const dev = device();
    syncHudObjective(dev !== lastDevice);
    lastDevice = dev;
  }

  // --- Checkpoints ------------------------------------------------------------------------------------------------------------------------------------------
  function checkpoint() {
    const s = currentStep();
    const [spawn, timeline] = STEP_START[s.id];
    lastCheckpoint = {
      version: 1, missionId: MISSION_ID, sectionId: s.sectionId, stepId: s.id, stepIndex, checkpointNumber: stepIndex, timeline, spawn: cloneSpawn(spawn), savedAt: Date.now(),
      ...(act2() ? { held: Math.min(P.dial - P.floor, Math.round(Math.max(door().heldSeconds, DOOR_START[s.id].held))), cross: Number(cross.toFixed(4)), fight: is('garrick_one') || is('garrick_two') ? (fight.phase === 'off' ? null : fight.save()) : null } : {}),
    };
    try {
      window.localStorage.setItem(OPENDOOR_CHECKPOINT_KEY, JSON.stringify(lastCheckpoint));
    } catch {
      // Storage can be blocked; the checkpoint still works for this page.
    }
    return { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } };
  }
  function readCheckpoint() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(OPENDOOR_CHECKPOINT_KEY) || 'null');
      const idx = raw ? indexOf(raw.stepId) : -1;
      if (idx < 0) return null;
      const [spawn, timeline] = STEP_START[raw.stepId];
      const from = DOOR_START[raw.stepId] ?? null;
      const number = (v, lo, hi, or) => (Number.isFinite(v) ? clamp(v, lo, hi) : or);
      return {
        ...raw, stepIndex: idx, timeline, spawn: cloneSpawn(isOpendoorX(raw.spawn?.x) ? raw.spawn : spawn),
        ...(from ? { held: number(raw.held, 0, P.dial, from.held), cross: number(raw.cross, 0, 1, from.cross) } : {}),
      };
    } catch {
      return null;
    }
  }
  function clearCheckpoint() {
    lastCheckpoint = null;
    try {
      window.localStorage.removeItem(OPENDOOR_CHECKPOINT_KEY);
    } catch {
      // Ignore storage errors.
    }
    return true;
  }

  // --- Lifecycle ---------------------------------------------------------------------------------------------------------------------------------------------
  function wake() {
    if (!active) hadGun = hasGun();
    active = true;
    enemies?.deactivateGroup('merrow');
    audio?.preloadVoices?.([...OPENDOOR_VOICE_IDS, ...Object.keys(SCENE_LINES)]);
  }
  function start({ fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
    if (fresh) cutscenes?.reset?.();
    wake();
    falls = tries = clicks = 0;
    released = '';
    seen.clear();
    radio.reset();
    Object.assign(runStats, { seconds: 0, kills: 0, shifts: 0, deaths: 0 });
    if (fresh) clearCheckpoint();
    const saved = useSavedCheckpoint && !fresh ? readCheckpoint() : null;
    lastCheckpoint = saved;
    if (saved) player.refillArmor();
    else player.resetArmor();
    enterStep(saved ? saved.stepIndex : 0, { load: true, fromCheckpoint: Boolean(saved) });
    if (stepIndex === 0) playLive(L10_INTRO);
    syncHudObjective();
    if (renderNow) post?.render(1 / 60);
    return getState();
  }
  function stop({ restoreSandbox = true } = {}) {
    if (live) endLive();
    active = false;
    radio.clear();
    dipFade = endFade = 0;
    ending = false;
    pending = '';
    hintUp = '';
    setUsePrompt('');
    hud?.clearHint?.();
    cap('');
    dropGroups();
    fight.stop();
    people.clear();
    seam = 0;
    eraGhost?.setAmount?.(null);
    viewmodel?.setDial?.(null);
    glass?.clear?.();
    for (const id of ['descent', 'crossing', 'last']) level.setCrowd?.(id, false);
    level.setCollision?.(0, { immediate: true });
    level.setSlip?.(false);
    sound?.quiet?.();
    rules?.setMode('tap');
    shiftModes?.reset?.();
    input?.setShiftHoldMode?.(false);
    pickups?.setGroupActive(ARMOR_GROUP, false);
    pickups?.clearAmmoDrops?.();
    if (!hadGun && stepIndex <= AT.tier_two && !endShown) weapon?.lock?.('palisade');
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
    const k = String(target ?? '').trim().toLowerCase();
    return indexOf(ALIASES[k] ?? k);
  }
  function skipTo(target, { renderNow = true } = {}) {
    const idx = resolveStep(target === 'outro' ? 'dead_click' : target);
    if (idx < 0) return { ok: false, reason: `Unknown mission step: ${target}`, state: getState() };
    wake();
    player.refillArmor();
    seen.clear();
    lastCheckpoint = null;
    enterStep(idx, { load: true });
    if (renderNow) post?.render(1 / 60);
    return { ok: true, state: getState() };
  }
  /** Debug: finishes the current step as if it had been played. On the last one that is the ending. */
  function completeStep({ renderNow = true } = {}) {
    if (!active) return { ok: false, reason: 'Mission is not active', state: getState() };
    if (stepIndex === LAST) ending = true;
    else {
      lastCheckpoint = null;
      enterStep(stepIndex + 1, { load: true });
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
    events?.emit('playerRespawned', { health: player.health, maxHealth: player.maxHealth, spawn: { ...cp.spawn }, timeline: cp.timeline, checkpoint: { ...cp, spawn: { ...cp.spawn } } });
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
    ...(rules ? [] : ['doorOpen', 'doorSlip', 'doorRestore', 'doorClosed', 'doorRelease', 'doorEmpty', 'deadClick'].map((name) => shiftModes?.on?.(name, () => onDoor(name)))),
  ];

  /** What the music director should do: 'off', 'auto' (by nearby fighting) or 'climax'. */
  function getMusic() {
    if (ending || is('gathering') || is('dead_click')) return 'off';
    if (act2()) return isOpen() ? 'climax' : 'off';
    return 'auto';
  }
  const r2 = (n) => Math.round(n * 100) / 100;
  function getState() {
    const s = currentStep();
    const d = door();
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
      live: live ? { id: live.def.id, t: r2(live.t) } : null,
      door: { open: isOpen(), slipping: slipping(), held: r2(d.heldSeconds), left: r2(d.left), own: Boolean(rules) },
      cross: r2(cross),
      last: r2(last),
      groups: groupsThrough(),
      garrick: { phase: fight.phase, state: fight.state, hp: Math.round(fight.hp), broken: fight.broken },
      doors: Object.fromEntries(DOORS.map((q) => [q.id, Boolean(level.isDoorOpen(q.id))])),
      catwalk: Boolean(level.catwalkOpen),
      ines,
      wave,
      cleared,
      remaining: countAlive(ALL_GROUPS),
      people: people.size,
      palisadeUnlocked: hasGun(),
      rough: r2(rough),
      falls,
      tries,
      clicks,
      released,
      spent: spentAt >= 0,
      cachesUsed: { ...cachesUsed },
      usePrompt,
      hint: hintUp,
      spokenLines: [...radio.spoken],
      runStats: { ...runStats, seconds: Math.round(runStats.seconds) },
      ending,
      endShown,
      endFade: r2(endFade),
      checkpointKey: OPENDOOR_CHECKPOINT_KEY,
      checkpoint: lastCheckpoint ? { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } } : null,
      steps: OPENDOOR_STEPS.map((x) => x.id),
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
      return false;
    },
    /** In the collision he stands where he is, with the button down and nothing in his hands. */
    get handsDown() {
      return active && live?.def === L10_COLLISION;
    },
    get walkScale() {
      return active && live?.def === L10_COLLISION ? 0 : 1;
    },
    get wakeFade() {
      return active ? Math.max(dipFade, endFade) : 0;
    },
    get runStats() {
      return { ...runStats, seconds: Math.round(runStats.seconds), ending, endShown };
    },
    steps: OPENDOOR_STEPS,
    spawns: SPAWNS,
    checkpointKey: OPENDOOR_CHECKPOINT_KEY,
    fight,
    freeSpot,
    start,
    stop,
    skipTo,
    completeStep,
    handleRespawn,
    checkpoint,
    clearCheckpoint,
    readCheckpoint,
    getState,
    getObjectiveLine,
    getMusic,
    tick,
    tickDriving() {},
    applyCamera,
    tickCinematic() {},
    dispose() {
      stop({ restoreSandbox: false });
      garrick.dispose();
      pairs?.dispose?.();
      for (const off of unsubs) off?.();
      unsubs.length = 0;
    },
  };
}
