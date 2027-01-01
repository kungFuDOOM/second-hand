/**
 * Mission controller for Level 9, OVERLAP (geometry in world/overlap, radio script in overlapLines.js, scenes in
 * cinematics/overlapScenes.js). A tap of the shift still crosses at once. A hold opens both cities for up to 2.5 s
 * (world/shiftModes.js), and the level teaches it in this order: hold to stand, to pass, to shoot, to break a pair,
 * and then all of it with forty families behind him. Nothing is new in the last two steps.
 *
 * Nobody can get stuck: a fall costs nothing, three failed tries at a place open a slower way round it, one half of a
 * pair can be killed alone, and where a wall comes through he is put on free floor.
 */
import { getControlPrompts } from '../core/input.js';
import { L9_BOTH, L9_INTRO, LIVE_SCENES } from '../cinematics/overlapScenes.js';
import { familyBehind } from '../combat/breacher.js';
import { pickTandemTarget, clearIn, worldOf, otherEra } from '../combat/weapons/tandem.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS, LINKS } from '../world/overlap/encounters.js';
import {
  CACHES, COLUMN_LENGTH, CUTS, DOORS, EAST, HOUSES, LOCKER, LOUDSPEAKER, NOW, ORIGIN_X, PLATFORM_Y, SHELTERS, SHELTER_AT, SPAWNS, THEN, WHEELS, WHEEL_REACH, X,
  alongColumn, isOverlapX, overlapZoneFor, roomAt, roomBounds,
} from '../world/overlap/layout.js';
import { OVERLAP_LINES, OVERLAP_VOICE_IDS, barkSpeaker, pickOverlapBark } from './overlapLines.js';
import { createRadioQueue } from './radioQueue.js';
import { RADIO } from './transitLines.js';

export { OVERLAP_VOICE_IDS };
export const OVERLAP_CHECKPOINT_KEY = 'sh-overlap-checkpoint';

const MISSION_ID = 'overlap';
const ARMOR_GROUP = 'l9-armor';
const OUTRO_ID = 'l9_outro';
const END_FADE_SECONDS = 1.8;
const CACHE_RADIUS = 1.9;
const USE_BUFFER_SECONDS = 0.2;
const DRY_SECONDS = 4;
const BODY = Object.freeze({ radius: 0.38, height: 1.8 });

/** Pacing, in seconds unless it says otherwise. */
export const OVERLAP_PACING = Object.freeze({
  tries: 3, // failed ones, before the slower way opens
  idleTry: 25, // in front of a gap without getting over it counts as one
  firstPair: 4,
  secondWave: 40, // the next lot, at the latest
  telegraph: 1.5,
  houseMin: 3.4, houseMax: 5.6, // a house stays in 2650 between 3 and 6 s
  houseGap: 3.2,
  column: 1.9, // m/s
  hurry: 2.6, // once the last gate moves
  quiet: 1.6, // since the last shot, before the families get up
  wheelHold: 1.5, // a wheel springs back
  bothFallback: 45,
  cross: 18, // the longest the last walk under the gate is waited for
});
const P = OVERLAP_PACING;
/** Metres from the first of the families to the last. */
export const COLUMN_BODY = 9.5;

const step = (id, label, sectionId, sectionTitle) => Object.freeze({ id, label, sectionId, sectionTitle });
export const OVERLAP_STEPS = Object.freeze([
  step('stairs', 'get down the stairwell', 'l9-stairs', 'Block 17 Stairwell'),
  step('alley', 'follow the underway', 'l9-alley', 'Underway Mouth'),
  step('pairs', 'break the linked pairs', 'l9-pairs', 'First Underway'),
  step('locker', 'open the LONGCASE locker', 'l9-pairs', 'Survey Store'),
  step('gauntlet', 'clear the long gallery', 'l9-gallery', 'Long Gallery'),
  step('column', 'lead the families through', 'l9-column', 'Under Old Town'),
  step('pumphall', 'hold the pump hall', 'l9-pump', 'Pump Hall'),
  step('gate', 'turn both wheels', 'l9-gate', 'Last Gate'),
]);
const LAST = OVERLAP_STEPS.length - 1;
const AT = Object.freeze(Object.fromEntries(OVERLAP_STEPS.map((s, i) => [s.id, i])));
const indexOf = (id) => AT[id] ?? -1;
const ALIASES = Object.freeze({
  'l9-stairs': 'stairs', start: 'stairs', 'l9-alley': 'alley', 'l9-pairs': 'pairs', pair: 'pairs', tandem: 'locker', 'l9-gallery': 'gauntlet', gallery: 'gauntlet',
  'l9-column': 'column', families: 'column', 'l9-pump': 'pumphall', pumps: 'pumphall', 'l9-gate': 'gate', wheels: 'gate', end: 'gate',
});
/** Where each step starts when it is loaded instead of played into, and in which era. */
export const STEP_START = Object.freeze(Object.fromEntries(OVERLAP_STEPS.map((s) => [s.id, Object.freeze([SPAWNS[s.id], NOW])])));

/** Waves of a fight: [group, the step's seconds before which it never comes]. The next comes when one man is left. */
const WAVES = Object.freeze({
  pairs: [GROUPS.first, GROUPS.second],
  gauntlet: [GROUPS.waveA, GROUPS.waveB],
  column: [GROUPS.order],
  pumphall: [GROUPS.hallA, GROUPS.hallB, GROUPS.hallC],
});
/** The shutter that goes up when the fight of a step is over. */
const DOOR_AFTER = Object.freeze({ pairs: 'pairs', gauntlet: 'gauntlet', pumphall: 'pumphall' });

const CALLOUTS = Object.freeze({
  stairs: { banner: ['OVERLAP', 'BLOCK 17, STAIR C'] },
  alley: { radio: [['l9_nell_bags', 1.2], ['l9_wren_underway', 7]] },
  pairs: { banner: ['FIRST UNDERWAY', 'BREAK THE LINK'] },
  locker: { banner: ['SURVEY STORE', 'LONGCASE, DIG NINE'], radio: [['l9_sato_tandem', 0.8]] },
  gauntlet: { banner: ['LONG GALLERY', 'TWO ON EACH SIDE'], radio: [['l9_garrick_twos', 1]] },
  column: { banner: ['FORTY FAMILIES', 'LEAD THEM THROUGH'], radio: [['l9_nell_move', 0.8], ['l9_ines_alder', 13], ['l9_notice_nothing', 22]] },
  pumphall: { banner: ['PUMP HALL', 'HOLD IT WHILE THEY PASS'], radio: [['l9_sato_door', 3]] },
  gate: { banner: ['LAST GATE', 'BOTH WHEELS TOGETHER'] },
});

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const cloneSpawn = (sp) => ({ x: Number(sp.x) || 0, y: Number(sp.y) || 0, z: Number(sp.z) || 0, yaw: Number(sp.yaw) || 0, pitch: Number(sp.pitch) || 0 });
/** "Press Q to SHIFT" says which key; the word for holding it is made from that. */
export const holdKey = (shiftHint) => /(?:Press|Tap|Hold)\s+(\S+)/.exec(shiftHint ?? '')?.[1] ?? 'SHIFT';

const SCENE_LINES = Object.fromEntries(
  Object.values(LIVE_SCENES).flatMap((s) => s.subtitles.map((q) => [q.voice, Object.freeze({ speaker: q.speaker, text: q.text, priority: RADIO.call })])),
);

export function createOverlapMission({
  level, player, cameraRig, weapon, enemies, pickups = null, shift, hud, lighting, post, time, audio, events, input,
  applyTimeline, getTimeline, getCollision, onComplete = null, cutscenes = null,
  shiftModes = null, eraGhost = null, createPairs = null, sound = null, particles = null, glass = null, viewmodel = null, settings = null,
  random = Math.random,
}) {
  // Registered once, dormant until the mission runs, so nothing is built or compiled mid level.
  for (const id of ALL_GROUPS) enemies?.spawnGroup(id, ENEMY_SPECS[id] ?? [], { active: false });
  pickups?.addGroup(ARMOR_GROUP, level.armorSpecs, { active: false });

  const radio = createRadioQueue({ lines: { ...OVERLAP_LINES, ...SCENE_LINES }, hud, audio });
  const pairs = createPairs?.({ enemies, weapon, events, windowSeconds: 0.5 }) ?? null;

  let active = false;
  let stepIndex = 0;
  let stepTime = 0;
  let lastCheckpoint = null;
  let lastDevice = '';
  let dipFade = 0;
  let endFade = 0;
  let ending = false;
  let endShown = false;
  let scene = ''; // the cutscene this mission is running
  let live = null; // { def, t, said, pulled }: a scene in the player's own eyes
  const seen = new Set(); // live scenes that have been played in this run
  let wave = 0;
  let cleared = false;
  let usePrompt = '';
  let useBuffer = 0;
  let dryFor = 0;
  let stuckFor = 0;
  let hintUp = '';
  let barkN = 0;
  let overlaps = 0; // how often he has held it
  let broken = 0; // links
  let falls = 0;
  let shotAgo = 99;
  let hadTandem = false;
  let sightWait = 0;
  const tries = { stairs: 0, alley: 0, gate: 0 };
  const idle = { stairs: 0, alley: 0, gate: 0 };
  const over = { stairs: false, alley: false };
  const cachesUsed = {};
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0 };
  const wheel = { then: 0, now: 0, held: false, done: false };
  const visit = { house: null, state: 'wait', left: 0, n: 0, last: null };
  const column = { on: false, d: 0, tape: 0, calm: true, through: 0 };
  const people = Array.from({ length: 6 }, () => ({ x: 0, z: 0 }));
  const nobody = [];
  const _o = player.pos.clone();
  const _d = player.pos.clone();
  const _pick = { x: 0, y: 0, z: 0, enemy: null, distance: 0, angle: 0 };
  const _p = { x: 0, z: 0 };

  const currentStep = () => OVERLAP_STEPS[stepIndex];
  const is = (id) => stepIndex === AT[id];
  const timelineNow = () => (getTimeline ? getTimeline() : NOW);
  const device = () => (input ? input.activeDevice : 'kbm');
  const hints = () => getControlPrompts(device()).hints;
  const key = () => holdKey(hints().shift);
  const dual = () => Boolean(shiftModes?.isDual);
  const lx = () => player.pos.x - ORIGIN_X;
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
    return radio.bark(pickOverlapBark(kind, barkN), { speaker: barkSpeaker(kind), ...options });
  };
  function buzz(k) {
    if (input?.activeDevice === 'touch') input.vibrate?.(Math.round(16 + 24 * k));
    else if (input?.activeDevice === 'gamepad') input.rumble?.(0.6 * k + 0.1, 0.4 * k, 160);
  }

  // --- HUD ------------------------------------------------------------------------------------------------
  function getObjectiveLine() {
    if (!active) return '';
    switch (currentStep().id) {
      case 'stairs':
        if (live?.def === L9_INTRO && live.t < L9_INTRO.hold) return '';
        return over.stairs ? 'Down the stairs.' : level.isHatchOpen?.('stairs') ? 'Cross by the catwalk.' : `Hold ${key()} and cross the gap.`;
      case 'alley':
        if (over.alley || lx() > CUTS[1].x1) return 'On into the first underway.';
        return lx() > CUTS[1].x0 - 9 ? (level.isHatchOpen?.('alley') ? 'Cross by the catwalk.' : `Hold ${key()} and cross the water.`) : 'Follow the underway.';
      case 'pairs':
        return cleared ? 'Through the shutter.' : wave === 0 ? 'Go on, along the underway.' : `Hold ${key()} and hit both halves of a pair.`;
      case 'locker':
        return 'Take the survey gun from the locker.';
      case 'gauntlet':
        return cleared ? 'Through the shutter.' : 'Clear the long gallery.';
      case 'column':
        return 'Lead the families on, shelter to shelter.';
      case 'pumphall':
        return cleared ? 'The way is open. Go on.' : 'Hold the pump hall while they pass.';
      case 'gate':
        if (wheel.done) return 'Get them under it.';
        return wheel.held ? 'Turn both wheels.' : `Between the wheels, hold ${key()} and turn both.`;
      default:
        return '';
    }
  }
  function getWaypoint() {
    switch (currentStep().id) {
      case 'stairs':
        return lx() < CUTS[0].x1 ? [X(CUTS[0].x1 + 1), 0] : [X(31), 0];
      case 'alley':
        return lx() < CUTS[1].x1 ? [X(CUTS[1].x1 + 1), 0] : [X(90.5), 0];
      case 'pairs':
        return cleared ? [X(140.5), 0] : wave === 0 ? [X(106), 2.6] : null;
      case 'locker':
        return [LOCKER.x, LOCKER.z + 0.8];
      case 'gauntlet':
        return cleared ? [X(216.5), 0] : null;
      case 'column':
        return [X(270.5), 0];
      case 'pumphall':
        return cleared ? [X(312.5), 0] : null;
      case 'gate':
        return wheel.done ? [X(334), 0] : [WHEELS[0].x - 0.7, 0];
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
    hud.setProgress?.(stepIndex / LAST, 'OVERLAP');
  }
  /** One hint of the level's own at a time; '' takes it back. */
  function setHint(text, seconds = Infinity) {
    if (text === hintUp) return;
    if (text) hud?.hint?.(text, seconds);
    else if (!usePrompt) hud?.clearHint?.();
    hintUp = seconds === Infinity ? text : '';
  }

  // --- Places to stand --------------------------------------------------------------------------------------------
  const standing = (world, x, y, z, drop = 0.5) => world.isSafeLanding(x, y, z, BODY.radius, BODY.height, { maxFloorDrop: drop }).ok;
  /** Free floor near (x, z), in the room it is in: rings that grow, then the start of the step. */
  function freeSpot(x, y, z) {
    const world = getCollision?.() ?? level.collision[timelineNow() === THEN ? 'then' : 'now'];
    const room = roomAt(x);
    const b = roomBounds(room);
    const floor = room.id === 'stairs' ? (y > PLATFORM_Y - 1.5 ? PLATFORM_Y : null) : 0;
    const [cx, cz] = [clamp(x, b.minX, b.maxX), clamp(z, b.minZ, b.maxZ)];
    if (floor !== null) {
      for (let r = 0; r < 14; r += 0.5) {
        const n = r === 0 ? 1 : Math.max(8, Math.round(r * 6));
        for (let i = 0; i < n; i++) {
          const [px, pz] = [cx + Math.cos((i / n) * Math.PI * 2) * r, cz + Math.sin((i / n) * Math.PI * 2) * r];
          if (px < b.minX || px > b.maxX || pz < b.minZ || pz > b.maxZ) continue;
          if (standing(world, px, floor + 0.01, pz)) return { x: px, y: floor, z: pz };
        }
      }
    }
    return cloneSpawn(STEP_START[currentStep().id][0]);
  }
  function putAt(sp, { fade = true } = {}) {
    player.teleport(sp.x, sp.y, sp.z, sp.yaw ?? player.yaw, sp.pitch ?? player.pitch ?? 0, getCollision?.() ?? null);
    player.vel?.set?.(0, 0, 0);
    cameraRig?.snap?.(player);
    if (fade) dipFade = Math.max(dipFade, 0.85);
  }
  /** Inside something solid (a house that came, an Overlap that closed in a wall): two ticks of it and he is moved. */
  function keepOutOfWalls() {
    const world = getCollision?.();
    if (!world || dual()) {
      stuckFor = 0;
      return;
    }
    const { x, y, z } = player.pos;
    stuckFor = world.testOverlap(x, y + 0.3, z, BODY.radius * 0.7, 0.6) ? stuckFor + 1 : 0;
    if (stuckFor < 2) return;
    stuckFor = 0;
    putAt(freeSpot(x, y, z), { fade: false });
    cameraRig?.addShakeTrauma?.(0.2);
  }

  // --- The cuts, and the slower way over them ------------------------------------------------------------------------
  function failedTry(id) {
    if (tries[id] === undefined || !active) return;
    tries[id] += 1;
    idle[id] = 0;
    if (tries[id] < P.tries) return;
    if (id === 'gate') {
      if (!wheel.held) hud?.hint?.('The pawls are in. A wheel stays where you turn it.', 5);
      wheel.held = true;
      return;
    }
    if (level.isHatchOpen?.(id)) return;
    level.setHatchOpen?.(id, true);
    const c = CUTS.find((q) => q.id === id);
    sound?.shutter?.({ x: X(c.x0 + 3), y: c.y + 1, z: c.hatch[1] });
    hud?.hint?.('A maintenance catwalk has come down on the right.', 5);
  }
  function updateCuts(dt) {
    for (const c of CUTS) {
      if (c.id !== currentStep().id) continue;
      const x = lx();
      if (x > c.x0 - 0.6 && x < c.x1 + 0.6 && player.pos.y < c.fall) {
        falls += 1;
        putAt({ x: X(c.back[0]), y: c.back[1], z: c.back[2], yaw: EAST, pitch: 0 });
        cameraRig?.addShakeTrauma?.(0.25);
        failedTry(c.id);
        return;
      }
      if (!over[c.id] && x > c.x1 && player.pos.y > c.y - 0.5) {
        over[c.id] = true;
        setHint('');
        syncHudObjective();
      }
      // Standing in front of it with no idea what to do is a failed try as well.
      if (!over[c.id] && !live && x > c.x0 - 10 && (idle[c.id] += dt) > P.idleTry) failedTry(c.id);
    }
    // Anywhere else there is no hole to fall into; if he finds one he is put back.
    if (player.pos.y < -5) {
      falls += 1;
      putAt(freeSpot(player.pos.x, 0, player.pos.z));
    }
  }

  // --- Live scenes ------------------------------------------------------------------------------------------------------
  function playLive(def) {
    if (seen.has(def.id)) return false;
    seen.add(def.id);
    live = { def, t: 0, said: 0, pulled: 0, prompted: false };
    if (def.free) player.setSpeedCap?.({ walk: 0, sprint: 0, slide: false });
    return true;
  }
  function endLive() {
    if (!live) return;
    const { def } = live;
    live = null;
    player.setSpeedCap?.(null);
    if (def !== L9_INTRO) return;
    handOver();
    if (is('stairs') && !over.stairs) setHint(`Hold ${key()}. Stand in both.`);
  }
  function tickLive(dt, cmd) {
    if (!live) return;
    const { def } = live;
    live.t += dt;
    if (def === L9_INTRO) {
      while (live.pulled < def.pulls.length && live.t >= def.pulls[live.pulled]) {
        live.pulled += 1;
        viewmodel?.triggerDenyJolt?.(); // the dial jumps under his fingers and sits down again
        sound?.cuff?.();
        buzz(0.2);
      }
      if (!live.prompted && live.t > 1.4 && live.t < def.hold) setHint(`${hints().use} to skip`);
      if (!live.prompted && live.t >= def.hold) {
        live.prompted = true;
        player.setSpeedCap?.(null);
        setHint(`Hold ${key()}. Stand in both.`);
        syncHudObjective();
      }
      if (useBuffer > 0 || (live.prompted && lx() > CUTS[0].x0 - 0.4) || (cmd?.shiftPressed && live.t > 1)) {
        useBuffer = 0;
        endLive();
        syncHudObjective();
        return;
      }
    }
    while (live.said < def.subtitles.length && live.t >= def.subtitles[live.said].t) {
      const q = def.subtitles[live.said];
      live.said += 1;
      const side = q.side ?? 0;
      const [fx, fz] = [-Math.sin(player.yaw), -Math.cos(player.yaw)];
      // A little ahead of him, and to the side the line belongs to. Ines is to the left, Okafor to the right.
      radio.say(q.voice, side ? { at: { x: player.pos.x + fx * 2 - fz * side, y: player.pos.y + 1.6, z: player.pos.z + fz * 2 + fx * side } } : {});
    }
    if (live && live.t >= def.dur) endLive();
  }
  /** The Colonel's kind of pistol, if he has not got one from somewhere else already. */
  function handOver() {
    if (!weapon?.unlocked?.includes?.('provost')) weapon?.unlock?.('provost', { equip: false });
    radio.say('l9_okafor_provost', { delay: 0.8 });
  }

  // --- Fights -------------------------------------------------------------------------------------------------------------
  function entityOf(id) {
    for (const e of enemies?.enemies ?? []) if (e.id === id) return e;
    return null;
  }
  function release(groupId, { alert = true } = {}) {
    enemies?.activateGroup(groupId, { alertPlayer: alert, resetBeforeActivate: true });
    for (const [a, b] of LINKS[groupId] ?? []) {
      const [one, two] = [entityOf(a), entityOf(b)];
      if (one && two) pairs?.link(one, two, { onBreak: onLinkBroken });
    }
  }
  function onLinkBroken(a, b) {
    if (!active) return;
    broken += 1;
    for (const e of [a, b]) if (e?.pos) particles?.burst?.('sparks', { x: e.pos.x, y: e.pos.y + 1.3, z: e.pos.z }, { timeline: e.timeline, scale: 1.1 });
    cameraRig?.addShakeTrauma?.(0.12);
    if (!bark(broken % 3 === 1 ? 'okafor' : 'broken', { delay: 0.35, priority: 3 })) return;
  }
  const dropGroups = () => {
    pairs?.reset?.();
    for (const id of ALL_GROUPS) enemies?.deactivateGroup(id);
  };
  function updateWaves() {
    const list = WAVES[currentStep().id];
    if (!list || cleared) return;
    const id = currentStep().id;
    if (wave === 0) {
      const ready = id === 'pairs' ? lx() > 97 || stepTime > P.firstPair + 8 : id === 'gauntlet' ? lx() > 163 || stepTime > 14 : id === 'column' ? lx() > 243 : lx() > 276 || stepTime > 6;
      if (!ready) return;
      nextWave(list);
      if (id === 'pairs') radio.say('l9_brandt_pairs', { delay: 0.5 });
      return;
    }
    const left = countAlive(list.slice(0, wave));
    if (wave < list.length) {
      const last = id === 'pairs' ? left === 0 : left <= 1 || stepTime - waveAt > P.secondWave;
      if (last && stepTime - waveAt > 1.5) nextWave(list);
      return;
    }
    if (left > 0) return;
    cleared = true;
    const door = DOOR_AFTER[id];
    if (door) openDoor(door);
    if (id !== 'column') bark('okafor', { delay: 0.5, priority: 2 });
    syncHudObjective();
  }
  let waveAt = 0;
  function nextWave(list) {
    release(list[wave]);
    wave += 1;
    waveAt = stepTime;
    bark('pairs', { delay: 0.5, priority: 2 });
    syncHudObjective();
  }
  function openDoor(id) {
    if (level.isDoorOpen(id)) return;
    level.setDoorOpen(id, true);
    const d = DOORS.find((q) => q.id === id);
    sound?.shutter?.({ x: X(d?.x ?? 330), y: 2, z: 0 });
  }

  // --- The Tandem-2 -----------------------------------------------------------------------------------------------------------
  const hasTandem = () => Boolean(weapon?.unlocked?.includes?.('tandem'));
  function updateLocker(tl) {
    if (hasTandem() && hadTandem && is('locker') && stepTime > 0.5 && lx() > 150) return void advanceStep();
    if (Math.hypot(player.pos.x - LOCKER.x, player.pos.z - LOCKER.z) < LOCKER.reach) {
      level.setTandemTaken?.(true);
      weapon?.unlock?.('tandem', { equip: true });
      audio?.playWeaponPickup?.();
      events?.emit('pickup', { id: LOCKER.id, kind: 'weapon', weapon: 'tandem', name: 'Tandem-2', amount: 1, timeline: tl });
      const how = { kbm: '0 or the wheel swaps to it.', gamepad: 'LB or the D-pad swaps to it.', touch: 'SWAP cycles to it.' }[device()] ?? '';
      advanceStep();
      hud?.hint?.(`Tandem-2: two barrels. In Overlap the second one finds the other city. ${how}`, 6);
    } else if (lx() > 157.5) advanceStep(); // he can do without
  }
  /** The small second sight: whom slug two would take if he fired now. Ten times a second is enough to look. */
  function updateSight(dt) {
    if (!glass) return;
    const other = dual() ? otherEra(shiftModes.eras?.()) : null;
    if (other === null || weapon?.active !== 'tandem' || !cameraRig?.getAimRay) {
      if (glass.sightOn) glass.setSight(null);
      sightWait = 0;
      _pick.enemy = null;
      return;
    }
    sightWait -= dt;
    if (sightWait <= 0) {
      sightWait = 0.05;
      cameraRig.getAimRay(player, _o, _d);
      pickTandemTarget({ origin: _o, dir: _d, enemies: enemies?.enemies, era: other, clear: (o, x, y, z) => clearIn(worldOf(other), o, x, y, z) }, _pick);
    }
    glass.setSight(_pick.enemy ? _pick : null, other);
  }

  // --- The houses that come through ---------------------------------------------------------------------------------------------
  const footprint = (h, pad = 0) => player.pos.x > X(h.x0) - pad && player.pos.x < X(h.x1) + pad && player.pos.z > h.z0 - pad && player.pos.z < h.z1 + pad;
  const freeSide = (h) => (h.free < 0 ? { z: h.z0 - BODY.radius - 0.15, dir: -1 } : { z: h.z1 + BODY.radius + 0.15, dir: 1 });
  function visitEnds() {
    if (visit.house) level.setHouse?.(visit.house.id, 'away');
    visit.house = null;
    visit.state = 'wait';
    visit.left = P.houseGap;
  }
  function updateHouses(dt) {
    if (!is('column')) {
      if (visit.house) visitEnds();
      return;
    }
    visit.left -= dt;
    const h = visit.house;
    if (visit.state === 'wait') {
      if (visit.left > 0) return;
      // The next one is the one he is about to walk past.
      const next = HOUSES.find((q) => q.x1 + 2 > lx()) ?? HOUSES[HOUSES.length - 1];
      if (next.x0 - lx() > 16) return;
      Object.assign(visit, { house: next, state: 'coming', left: P.telegraph });
      level.setHouse?.(next.id, 'coming');
      const at = { x: X((next.x0 + next.x1) / 2), y: 2, z: (next.z0 + next.z1) / 2 };
      sound?.grind?.(at, P.telegraph);
      return;
    }
    const at = { x: X((h.x0 + h.x1) / 2), y: 0.3, z: (h.z0 + h.z1) / 2 };
    const near = clamp(1 - Math.hypot(at.x - player.pos.x, at.z - player.pos.z) / 24, 0, 1);
    if (visit.state === 'coming') {
      // Dust out of the joints, and the picture shivers with the ground.
      cameraRig?.addShakeTrauma?.((settings?.state?.reducedShake ? 0.3 : 0.8) * near * dt);
      if (random() < dt * 14) particles?.burst?.('dust', { x: X(h.x0 + random() * (h.x1 - h.x0)), y: random() < 0.5 ? 0.2 : 4.6, z: h.z0 + random() * (h.z1 - h.z0) }, { timeline: NOW, scale: 0.9 });
      if (timelineNow() === NOW && visit.left < 0.5 && footprint(h, 0.3)) player.pos.z += freeSide(h).dir * Math.min(5 * dt, Math.abs(freeSide(h).z - player.pos.z));
      if (visit.left > 0) return;
      // Whoever still stands in it is out of it before it is solid.
      if (timelineNow() === NOW && footprint(h, BODY.radius + 0.02) && player.pos.y < h.h) {
        player.pos.z = freeSide(h).z;
        cameraRig?.addShakeTrauma?.(0.4);
        buzz(0.8);
      }
      for (const e of enemies?.enemies ?? []) {
        if (!e.active || e.timeline !== NOW || e.pos.x < X(h.x0) - 0.5 || e.pos.x > X(h.x1) + 0.5 || e.pos.z < h.z0 - 0.5 || e.pos.z > h.z1 + 0.5) continue;
        e.pos.z = freeSide(h).z;
      }
      visit.n += 1;
      Object.assign(visit, { state: 'here', left: P.houseMin + random() * (P.houseMax - P.houseMin) });
      level.setHouse?.(h.id, 'here');
      sound?.slam?.(at);
      for (let i = 0; i < 5; i++) particles?.burst?.('dust', { x: X(h.x0 + (i / 4) * (h.x1 - h.x0)), y: 0.3, z: freeSide(h).z - freeSide(h).dir * 0.4 }, { timeline: NOW, scale: 2 });
      cameraRig?.addShakeTrauma?.(0.45 * near);
      buzz(near);
      if (!radio.spoken.has('l9_okafor_house')) radio.say('l9_okafor_house', { delay: 0.3 });
      return;
    }
    if (visit.left > 0) return;
    sound?.gone?.(at);
    particles?.burst?.('dust', at, { timeline: NOW, scale: 2.2 });
    visitEnds();
  }

  // --- The families --------------------------------------------------------------------------------------------------------------------
  /** How far along their way they may go now. */
  function columnGoal() {
    if (is('gate')) return wheel.done ? COLUMN_LENGTH : SHELTER_AT[6];
    if (is('pumphall')) return SHELTER_AT[5];
    let goal = SHELTER_AT[0];
    for (let i = 1; i <= 4; i++) if (player.pos.x > X(SHELTERS[i].x) + 4) goal = SHELTER_AT[i];
    return goal;
  }
  function placeColumn(d) {
    column.d = d;
    level.crowd?.setProgress?.(clamp((d - COLUMN_BODY) / (COLUMN_LENGTH - COLUMN_BODY), 0, 1));
  }
  function updateColumn(dt) {
    if (!column.on) return;
    shotAgo += dt;
    const calm = shotAgo > P.quiet;
    if (calm !== column.calm) {
      column.calm = calm;
      level.crowd?.setCrouch?.(!calm);
      if (!calm && random() < 0.4) bark('families', { delay: 0.6 });
    }
    const goal = columnGoal();
    // Behind the parapet they keep low and keep moving; in the open they wait for it to be over.
    const pace = wheel.done ? P.hurry : calm ? P.column : is('pumphall') ? P.column * 0.5 : 0;
    if (goal > column.d) placeColumn(Math.min(goal, column.d + pace * dt));
    level.crowd?.setPlayer?.(player.pos);
    for (let i = 0; i < people.length; i++) {
      alongColumn(column.d - (i * COLUMN_BODY) / (people.length - 1), _p);
      people[i].x = _p.x;
      people[i].z = _p.z;
    }
  }
  const families = () => (active && column.on ? people : nobody);

  // --- The last gate ----------------------------------------------------------------------------------------------------------------------
  const betweenWheels = (w) => Math.hypot(player.pos.x - w.x, player.pos.z - w.z) <= WHEEL_REACH;
  /** The wheels he could turn right now: both while both eras are open, otherwise the one that is here. */
  function wheelsInReach() {
    const eras = dual() ? [THEN, NOW] : [timelineNow()];
    return WHEELS.filter((w) => eras.includes(w.era) && wheel[w.id] <= 0 && betweenWheels(w));
  }
  function turnWheels() {
    for (const w of wheelsInReach()) {
      wheel[w.id] = wheel.held ? Infinity : P.wheelHold;
      level.setWheel?.(w.id, 1);
      sound?.wheel?.({ x: w.x, y: 1.2, z: w.z });
      buzz(0.4);
    }
    if (wheel.then > 0 && wheel.now > 0) openGate();
  }
  function openGate() {
    if (wheel.done) return;
    wheel.done = true;
    wheel.then = wheel.now = Infinity;
    setUsePrompt('', false);
    level.setDoorOpen('gate', true);
    sound?.shutter?.({ x: X(330), y: 2, z: 0 });
    cameraRig?.addShakeTrauma?.(0.2);
    radio.say('l9_wren_gate', { delay: 0.3 });
    syncHudObjective();
  }
  function updateGate(dt) {
    if (!wheel.done) {
      if (Math.hypot(player.pos.x - WHEELS[0].x, player.pos.z) < 4 && (idle.gate += dt) > P.idleTry) failedTry('gate');
      for (const w of WHEELS) {
        if (wheel[w.id] <= 0 || wheel[w.id] === Infinity) continue;
        wheel[w.id] -= dt;
        if (wheel[w.id] > 0) continue;
        wheel[w.id] = 0;
        level.setWheel?.(w.id, 0);
        sound?.wheelBack?.({ x: w.x, y: 1.2, z: w.z });
        failedTry('gate');
      }
      return;
    }
    column.through += dt;
    // The last of them is under it, or the scene takes over while they still walk.
    if (column.d >= COLUMN_LENGTH - 0.5 || column.through > P.cross) startEnding();
  }

  // --- Things with a USE prompt ---------------------------------------------------------------------------------------------------------------
  function setUsePrompt(text, available) {
    if (text === usePrompt) return;
    usePrompt = text;
    input?.setUseAvailable?.(available);
    if (text) {
      hud?.hint?.(text, Infinity);
      hintUp = '';
    } else hud?.clearHint?.();
  }
  function updateUse() {
    if (live?.def === L9_INTRO) {
      input?.setUseAvailable?.(!live.prompted);
      return;
    }
    const turnable = is('gate') && !wheel.done ? wheelsInReach() : nobody;
    if (!turnable.length) {
      setUsePrompt('', false);
      return;
    }
    setUsePrompt(turnable.length > 1 ? `${hints().use} to turn both wheels` : wheel.held || dual() ? `${hints().use} to turn the wheel` : `Hold ${key()}, then ${hints().use} to turn both wheels`, true);
    if (useBuffer <= 0) return;
    useBuffer = 0;
    turnWheels();
  }

  // --- Supplies ---------------------------------------------------------------------------------------------------------------------------------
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
      if (cachesUsed[c.id] || (c.timeline !== tl && !dual())) continue;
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
  /** An empty gun in a fight: the lockers open again, and in the gallery and the hall there is always one in reach. */
  function updateDry(dt) {
    const fight = WAVES[currentStep().id] && !cleared;
    dryFor = fight && weapon?.ammo === 0 && weapon.reserve === 0 ? dryFor + dt : 0;
    if (dryFor < DRY_SECONDS) return;
    dryFor = 0;
    for (const c of CACHES) {
      cachesUsed[c.id] = false;
      level.setCacheUsed?.(c.id, false);
    }
    const near = CACHES.some((c) => Math.abs(c.x - player.pos.x) < 30);
    if (!near) weapon.restock?.();
    hud?.hint?.(near ? 'The supply lockers are open again.' : 'Okafor slides you a bag of magazines.', 4);
  }

  // --- Steps ---------------------------------------------------------------------------------------------------------------------------------------
  function enterStep(nextIndex, { load = false, fromCheckpoint = false } = {}) {
    stepIndex = clamp(nextIndex, 0, LAST);
    const { id } = currentStep();
    const rebuild = load || fromCheckpoint;
    stepTime = waveAt = 0;
    useBuffer = 0;
    ending = endShown = false;
    endFade = 0;
    wave = 0;
    cleared = false;
    for (const k of Object.keys(idle)) idle[k] = 0;
    if (rebuild) {
      radio.clear();
      endLive0();
      dipFade = dryFor = stuckFor = 0;
      dropGroups();
      visitEnds();
      hintUp = '';
      setUsePrompt('', false);
      glass?.setFeed?.(null);
      for (const d of DOORS) level.setDoorOpen(d.id, stepIndex > AT[d.id === 'pairs' ? 'pairs' : d.id], { immediate: true });
      level.setDoorOpen('gate', false, { immediate: true });
      for (const c of CUTS) {
        over[c.id] = stepIndex > AT[c.id];
        // A way that has opened stays open when he dies; a fresh load has it shut.
        if (!fromCheckpoint) tries[c.id] = 0;
        level.setHatchOpen?.(c.id, tries[c.id] >= P.tries, { immediate: true });
      }
      if (!fromCheckpoint) tries.gate = 0;
      Object.assign(wheel, { then: 0, now: 0, held: tries.gate >= P.tries, done: false });
      for (const w of WHEELS) level.setWheel?.(w.id, 0);
      if (stepIndex > AT.stairs && !weapon?.unlocked?.includes?.('provost')) weapon?.unlock?.('provost', { equip: false });
      if (stepIndex > AT.locker) weapon?.unlock?.('tandem', { equip: false });
      else if (!hadTandem) weapon?.lock?.('tandem');
      level.setTandemTaken?.(stepIndex > AT.locker);
      const [spawn, timeline] = STEP_START[id];
      const saved = fromCheckpoint && lastCheckpoint ? lastCheckpoint : null;
      const sp = saved?.spawn ?? spawn;
      shiftModes?.reset?.();
      applyTimeline(saved?.timeline ?? timeline, { renderNow: false });
      player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
      cameraRig?.snap?.(player);
      lighting?.setZone?.(overlapZoneFor(player.pos.x));
      lighting?.invalidateShadows?.();
      resetSupplies();
      shotAgo = 99;
      column.through = 0;
    }
    learn();
    column.on = stepIndex >= AT.column;
    level.setFamilies?.(column.on);
    if (column.on && (rebuild || id === 'column')) {
      column.calm = true;
      level.crowd?.setCrouch?.(false);
      placeColumn(SHELTER_AT[id === 'column' ? 0 : id === 'pumphall' ? 4 : 6] - (id === 'gate' ? 4 : 0));
    }
    // He ran ahead: behind the shutter, where he cannot see it, they have come as far as the pumps.
    if (id === 'gate' && column.d < SHELTER_AT[5]) placeColumn(SHELTER_AT[5]);
    if (id === 'column') visit.left = 2.2;
    if (!fromCheckpoint) checkpoint();
    const c = CALLOUTS[id];
    if (c?.banner && !(id === 'stairs' && !seen.has(L9_INTRO.id))) hud?.banner?.(c.banner[0], c.banner[1]);
    for (const [line, delay] of c?.radio ?? []) radio.say(line, { delay, ...(line === 'l9_notice_nothing' ? { at: LOUDSPEAKER } : {}) });
    syncHudObjective();
    hud?.sync();
    return getState();
  }
  const endLive0 = () => {
    if (live) player.setSpeedCap?.(null);
    live = null;
  };
  /** From here on the button can be held. */
  function learn() {
    if (shiftModes?.mode !== 'overlap') shiftModes?.setMode?.('overlap');
    input?.setShiftHoldMode?.(true);
  }
  const advanceStep = () => enterStep(stepIndex + 1);

  // --- The last scene ---------------------------------------------------------------------------------------------------------------------------------
  function onSceneEvent(id) {
    const low = settings?.quality === 'Low';
    if (/^cctv_/.test(id)) {
      level.setPost?.(false);
      level.setTape?.(true);
      glass?.setFeed?.(id, { low });
      if (id !== 'cctv_2') level.setHouse?.('h2', 'away');
    } else if (id === 'post') {
      glass?.setFeed?.(null);
      level.setHouse?.('h2', 'away');
      level.setPost?.(true);
    } else if (id === 'house_on') level.setHouse?.('h2', 'here');
    else if (id === 'ghost_on') eraGhost?.setAmount?.(0.5);
    else if (id === 'dead') {
      glass?.cut?.();
      eraGhost?.setAmount?.(null);
    }
  }
  function startEnding() {
    if (ending) return;
    ending = true;
    dipFade = 0;
    setUsePrompt('', false);
    hud?.clearHint?.();
    hintUp = '';
    glass?.setSight?.(null);
    dropGroups();
    visitEnds();
    radio.clear();
    shiftModes?.reset?.(); // nothing is held open in a scene
    setEra(NOW);
    if (cutscenes?.canPlay?.(OUTRO_ID)) {
      scene = OUTRO_ID;
      column.tape = 0;
      level.setFamilies?.(false);
      if (!cutscenes.play(OUTRO_ID, { onEnd: endOutro, onEvent: onSceneEvent })) scene = '';
    }
    syncHudObjective();
  }
  function clearOutro() {
    if (!scene) return;
    scene = '';
    glass?.setFeed?.(null);
    eraGhost?.setAmount?.(null);
    level.setPost?.(false);
    level.setTape?.(false);
    for (const h of HOUSES) level.setHouse?.(h.id, 'away');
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
    cutscenes?.cancel?.();
    clearOutro();
  }
  function showEnd() {
    endShown = true;
    onComplete?.({ ...runStats, seconds: Math.round(runStats.seconds) });
  }
  function tickCinematic(dt) {
    if (!active || !(dt > 0)) return;
    glass?.tick?.(dt);
    if (!scene) return;
    column.tape += dt;
    level.runTape?.(column.tape);
    sound?.tick?.(dt);
  }

  // --- The tick ------------------------------------------------------------------------------------------------------------------------------------------
  function tick(dt, cmd = null) {
    if (!active || !player) return;
    if (scene) return; // tickCinematic has it
    lighting?.setZone?.(overlapZoneFor(player.pos.x));
    if (player.dead) {
      endLive0();
      setUsePrompt('', false);
      glass?.setSight?.(null);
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
    if (shiftModes && shiftModes.mode !== 'overlap') learn();
    const tl = timelineNow();
    radio.tick(dt);
    tickLive(dt, cmd);
    pairs?.tick?.(dt);
    sound?.setLevel?.(1);
    sound?.setEra?.(tl);
    sound?.tick?.(dt);
    updateHouses(dt);
    keepOutOfWalls();
    updateCuts(dt);
    updateColumn(dt);
    updateWaves();
    updateDry(dt);
    updateCaches(tl);
    updateSight(dt);

    switch (currentStep().id) {
      case 'stairs':
        if (lx() > 30.4 && player.pos.y < 1) advanceStep();
        break;
      case 'alley':
        if (!seen.has(L9_BOTH.id) && (lx() > 70 || stepTime > P.bothFallback)) playLive(L9_BOTH);
        if (lx() > 91) advanceStep();
        break;
      case 'pairs':
        if (cleared && lx() > 141) advanceStep();
        break;
      case 'locker':
        updateLocker(tl);
        break;
      case 'gauntlet':
        if (cleared && lx() > 217.2) advanceStep();
        break;
      case 'column':
        if (lx() > 271.6) advanceStep();
        break;
      case 'pumphall':
        if (cleared && lx() > 313.4) advanceStep();
        break;
      case 'gate':
        updateGate(dt);
        break;
      default:
    }
    if (ending || player.dead) return;
    updateUse();
    useBuffer = Math.max(0, useBuffer - dt);
    const dev = device();
    syncHudObjective(dev !== lastDevice);
    lastDevice = dev;
  }

  // --- Checkpoints ------------------------------------------------------------------------------------------------------------------------------------------
  function checkpoint(customSpawn = null) {
    const s = currentStep();
    const [spawn, timeline] = STEP_START[s.id];
    lastCheckpoint = {
      version: 1, missionId: MISSION_ID, sectionId: s.sectionId, stepId: s.id, stepIndex, checkpointNumber: stepIndex, timeline,
      spawn: cloneSpawn(customSpawn ?? spawn), savedAt: Date.now(),
    };
    try {
      window.localStorage.setItem(OVERLAP_CHECKPOINT_KEY, JSON.stringify(lastCheckpoint));
    } catch {
      // Storage can be blocked; the checkpoint still works for this page.
    }
    return { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } };
  }
  function readCheckpoint() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(OVERLAP_CHECKPOINT_KEY) || 'null');
      const idx = raw ? indexOf(raw.stepId) : -1;
      if (idx < 0) return null;
      const [spawn, timeline] = STEP_START[raw.stepId];
      const own = !isOverlapX(raw.spawn?.x);
      return { ...raw, stepIndex: idx, timeline: own || (raw.timeline !== THEN && raw.timeline !== NOW) ? timeline : raw.timeline, spawn: cloneSpawn(own ? spawn : raw.spawn) };
    } catch {
      return null;
    }
  }
  function clearCheckpoint() {
    lastCheckpoint = null;
    try {
      window.localStorage.removeItem(OVERLAP_CHECKPOINT_KEY);
    } catch {
      // Ignore storage errors.
    }
    return true;
  }

  // --- Lifecycle ---------------------------------------------------------------------------------------------------------------------------------------------
  function wake() {
    if (!active) hadTandem = hasTandem();
    active = true;
    enemies?.deactivateGroup('merrow');
    audio?.preloadVoices?.([...OVERLAP_VOICE_IDS, ...Object.keys(SCENE_LINES)]);
  }
  function start({ fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
    dropScene();
    if (fresh) cutscenes?.reset?.();
    wake();
    overlaps = broken = falls = 0;
    seen.clear();
    radio.reset();
    for (const k of Object.keys(tries)) tries[k] = 0;
    Object.assign(runStats, { seconds: 0, kills: 0, shifts: 0, deaths: 0 });
    if (fresh) clearCheckpoint();
    const saved = useSavedCheckpoint && !fresh ? readCheckpoint() : null;
    lastCheckpoint = saved;
    if (saved) player.refillArmor();
    else player.resetArmor();
    enterStep(saved ? saved.stepIndex : 0, { load: true, fromCheckpoint: Boolean(saved) });
    if (stepIndex === 0) playLive(L9_INTRO);
    syncHudObjective();
    if (renderNow) post?.render(1 / 60);
    return getState();
  }
  function stop({ restoreSandbox = true } = {}) {
    dropScene();
    endLive0();
    active = false;
    radio.clear();
    dipFade = endFade = 0;
    ending = false;
    hintUp = '';
    setUsePrompt('', false);
    hud?.clearHint?.();
    glass?.setSight?.(null);
    glass?.setFeed?.(null);
    dropGroups();
    visitEnds();
    column.on = false;
    level.setFamilies?.(false);
    sound?.quiet?.();
    sound?.tick?.(0);
    shiftModes?.reset?.();
    input?.setShiftHoldMode?.(false);
    pickups?.setGroupActive(ARMOR_GROUP, false);
    pickups?.clearAmmoDrops?.();
    if (!hadTandem && stepIndex <= AT.locker) weapon?.lock?.('tandem');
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
    if (target === 'outro') {
      const at = skipTo('gate', { renderNow: false });
      cutscenes?.setEnabled?.(true);
      startEnding();
      return { ...at, state: getState() };
    }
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
    if (is('gate')) startEnding();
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

  const unsubs = [
    shift?.on?.('shift', () => {
      if (active) runStats.shifts += 1;
    }),
    events?.on?.('kill', () => {
      if (active) runStats.kills += 1;
    }),
    events?.on?.('shot', () => (shotAgo = 0)),
    events?.on?.('hit', () => (shotAgo = 0)),
    events?.on?.('enemyShot', () => (shotAgo = 0)),
    shiftModes?.on?.('overlapStart', () => {
      if (!active) return;
      overlaps += 1;
      if (live?.def === L9_INTRO) endLive();
      if (is('alley') && lx() > 36) playLive(L9_BOTH);
    }),
    shiftModes?.on?.('overlapEnd', () => {
      if (!active || ending) return;
      const c = CUTS.find((q) => q.id === currentStep().id);
      // He opened it at the edge and it closed with him still on this side.
      if (c && !over[c.id] && lx() > c.x0 - 2.5 && lx() < c.split) failedTry(c.id);
      keepOutOfWalls();
    }),
  ];

  /** What the music director should do: 'off', 'auto' (by nearby fighting) or 'climax'. */
  function getMusic() {
    if (ending || is('stairs') || is('locker')) return 'off';
    if (is('pumphall') && !cleared) return 'climax';
    return is('gate') ? 'off' : 'auto';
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
      live: live ? { id: live.def.id, t: r2(live.t) } : null,
      tries: { ...tries },
      hatches: Object.fromEntries(CUTS.map((c) => [c.id, Boolean(level.isHatchOpen?.(c.id))])),
      doors: Object.fromEntries([...DOORS.map((d) => d.id), 'gate'].map((id) => [id, Boolean(level.isDoorOpen(id))])),
      wheels: { then: wheel.then > 0, now: wheel.now > 0, held: wheel.held, done: wheel.done },
      house: visit.house ? { id: visit.house.id, state: visit.state, left: r2(visit.left) } : null,
      visits: visit.n,
      column: { on: column.on, d: r2(column.d), goal: r2(column.on ? columnGoal() : 0), length: r2(COLUMN_LENGTH), calm: column.calm },
      overlaps,
      broken,
      links: pairs?.size ?? 0,
      falls,
      usePrompt,
      wave,
      waves: WAVES[s.id]?.length ?? 0,
      cleared,
      remaining: countAlive(ALL_GROUPS),
      tandemUnlocked: hasTandem(),
      scene,
      cachesUsed: { ...cachesUsed },
      spokenLines: [...radio.spoken],
      runStats: { ...runStats, seconds: Math.round(runStats.seconds) },
      ending,
      endShown,
      endFade: r2(endFade),
      checkpointKey: OVERLAP_CHECKPOINT_KEY,
      checkpoint: lastCheckpoint ? { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } } : null,
      steps: OVERLAP_STEPS.map((x) => x.id),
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
    get handsDown() {
      return false;
    },
    get walkScale() {
      return 1;
    },
    get wakeFade() {
      return active ? Math.max(dipFade, endFade) : 0;
    },
    get runStats() {
      return { ...runStats, seconds: Math.round(runStats.seconds), ending, endShown };
    },
    steps: OVERLAP_STEPS,
    spawns: SPAWNS,
    checkpointKey: OVERLAP_CHECKPOINT_KEY,
    families,
    /** Would a shot from there go past him into the families? */
    behindHolt: (from) => familyBehind(from, player.pos, families()),
    onHold: () => bark('hold', { priority: 2 }),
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
    applyCamera() {},
    tickCinematic,
    dispose() {
      stop({ restoreSandbox: false });
      pairs?.dispose?.();
      for (const off of unsubs) off?.();
      unsubs.length = 0;
    },
  };
}
