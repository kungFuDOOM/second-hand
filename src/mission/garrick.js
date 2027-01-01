/**
 * Mission controller for Level 8, GARRICK (geometry in world/garrick, radio script in garrickLines.js). Same surface as the
 * missions before it. For one level the player is the man who hunts Holt: slower, heavier, one pistol, and a tether that
 * gives him four seconds of 2411 before it drags him home.
 *   1. The command post: Hart talks, he walks. Order 7 is on a screen and Block 17 is not on it.
 *   2. The gantry over the Dig: two cuts in the walkway, two crossings through the park.
 *   3. The tether workshop: five of Kit Rowan's crew, and a barred door that stands open in 2411.
 *   4. The rig stores: six more on two floors, three rigs to secure.
 *   5. The head of the Dig: Rowan puts her hands up, and he lets her go.
 *   6. The pilot's room: his father's last log.
 */
import { getControlPrompts } from '../core/input.js';
import {
  BRANDT, CACHES, CONSOLE, CROSSINGS, FALL_LIMIT, GATES, HART, NOW, PARK, RIGS, ROWAN, ROWAN_EXIT, SPAWNS, TERMINAL, THEN, TRIGGERS, garrickZoneFor, isGarrickX,
} from '../world/garrick/layout.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS, STORES, WORKSHOP_RETREAT } from '../world/garrick/encounters.js';
import { createPerson } from '../world/garrick/people.js';
import { TETHER, createTether } from '../world/garrick/tether.js';
import { ORDER_SCENE } from '../cinematics/garrickScenes.js';
import { createRadioQueue } from './radioQueue.js';
import { GARRICK_LINES, GARRICK_VOICE_IDS, pickGarrickBark } from './garrickLines.js';

export { GARRICK_VOICE_IDS };
export const GARRICK_CHECKPOINT_KEY = 'sh-garrick-checkpoint';

const MISSION_ID = 'garrick';
const ARMOR_GROUP = 'l8-armor';
const INTRO_ID = 'l8_intro';
const OUTRO_ID = 'l8_outro';
const END_FADE_SECONDS = 1.8;
const CACHE_RADIUS = 1.9;
const USE_BUFFER_SECONDS = 0.2;
const DRY_SECONDS = 4;
const START_ROUNDS = Object.freeze({ magazine: 8, reserve: 40 });

/** Pacing, in seconds unless it says otherwise. */
export const GARRICK_PACING = Object.freeze({
  rigSeconds: 1.2,
  secondHalf: 22, // the upper floor of the stores wakes, at the latest
  retreatAt: 2, // of the workshop's five
  retreatLimit: 12,
  cease: 2, // without a shot, and Rowan believes him
  talk: 3.2, // metres: or he walks up to her
  fallDamage: 8, // over the edge of the gantry
  stride: 1.95, // metres to a step
  winded: 1.6, // of sprinting before he can be heard
});
const P = GARRICK_PACING;

const step = (id, label, sectionId, sectionTitle) => Object.freeze({ id, label, sectionId, sectionTitle });
export const GARRICK_STEPS = Object.freeze([
  step('post', 'hear the Administrator out', 'l8-post', 'Command Post'),
  step('gallery', 'cross the Dig', 'l8-gallery', 'Gantry, Dig Nine'),
  step('workshop', 'take the workshop back', 'l8-workshop', 'Tether Workshop'),
  step('stores', 'secure three tether rigs', 'l8-stores', 'Rig Stores'),
  step('standoff', 'stop Kit Rowan', 'l8-standoff', 'Head of the Dig'),
  step('log', 'the pilot\'s room', 'l8-log', "Pilot's Room"),
]);
const LAST = GARRICK_STEPS.length - 1;
const indexOf = (id) => GARRICK_STEPS.findIndex((s) => s.id === id);
const AT = Object.freeze(Object.fromEntries(GARRICK_STEPS.map((s, i) => [s.id, i])));
const ALIASES = Object.freeze({ order: 'post', office: 'post', dig: 'gallery', gantry: 'gallery', fight: 'workshop', rigs: 'stores', rowan: 'standoff', owen: 'log', end: 'log' });
export const STEP_START = Object.freeze(Object.fromEntries(GARRICK_STEPS.map((s) => [s.id, SPAWNS[s.id]])));

/** On entering a step: a banner, and radio lines as [id, delay]. */
const CALLOUTS = Object.freeze({
  gallery: { banner: ['THE DIG', 'FOUR SECONDS IN 2411'], radio: [['l8_garrick_tether', 0.8], ['l8_brandt_crew', 7], ['l8_notice_tiers', 15]] },
  workshop: { banner: ['LONGCASE WORKSHOP', 'FIVE OF THE CREW'], radio: [['l8_rowan_flattered', 1], ['l8_garrick_yield', 5]] },
  stores: { banner: ['RIG STORES', 'SECURE THREE TETHER RIGS'], radio: [['l8_rowan_glitch', 6], ['l8_garrick_mine', 11]] },
  standoff: { banner: ['HEAD OF THE DIG', 'KIT ROWAN'] },
  log: { radio: [['l8_marsh_lift', 7], ['l8_garrick_marsh', 11]] },
});

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const cloneSpawn = (sp) => ({ x: Number(sp.x) || 0, y: Number(sp.y) || 0, z: Number(sp.z) || 0, yaw: Number(sp.yaw) || 0, pitch: Number(sp.pitch) || 0 });
const near = (p, s, reach = s.reach) => Math.hypot(p.x - s.x, p.z - s.z) <= reach && Math.abs(p.y - s.y) < 1.2;

export function createGarrickMission({
  level, player, cameraRig, weapon, enemies, pickups = null, shift, shiftModes = null, hud, lighting, post, time, audio, events, input,
  applyTimeline, getTimeline, getCollision, onComplete = null, cutscenes = null, cast = null, viewmodel = null, sound = null,
  tetherRig = null, setProvostEmpty = null,
}) {
  // Registered once, dormant until the mission runs, so nothing is built or compiled mid level.
  for (const id of ALL_GROUPS) enemies?.spawnGroup(id, ENEMY_SPECS[id], { active: false });
  pickups?.addGroup(ARMOR_GROUP, level.armorSpecs, { active: false });
  const radio = createRadioQueue({ lines: GARRICK_LINES, hud, audio });

  let active = false;
  let stepIndex = 0;
  let stepTime = 0;
  let lastCheckpoint = null;
  let lastDevice = '';
  let dipFade = 0; // black that clears by itself
  let endFade = 0;
  let ending = false;
  let endShown = false;
  let scene = ''; // the cutscene this mission is running
  let orderTime = -1; // seconds into ORDER SEVEN, -1 before and after
  let orderNext = 0;
  let read = false;
  let wave = 0;
  let usePrompt = '';
  let useBuffer = 0;
  let work = null; // the rig he has his hands on
  let yielded = -1; // seconds since Rowan put her hands up
  let quietFor = 0; // and since he last fired
  let letGo = false;
  let retreating = -1;
  let dryFor = 0;
  let falls = 0;
  let barkN = 0;
  let lastAmmo = -1;
  let walked = 0;
  let sprinted = 0;
  let breathIn = 0;
  let breathOut = false;
  let crossings = 0;
  const rigs = {};
  const cachesUsed = {};
  const people = {}; // hart, brandt, rowan
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0 };
  const _last = { x: 0, z: 0 };

  const currentStep = () => GARRICK_STEPS[stepIndex];
  const is = (id) => stepIndex === AT[id];
  const timelineNow = () => (getTimeline ? getTimeline() : NOW);
  const device = () => (input ? input.activeDevice : 'kbm');
  const hints = () => getControlPrompts(device()).hints;
  const setEra = (tl) => {
    if (timelineNow() !== tl) applyTimeline(tl, { renderNow: false });
  };
  const alive = (groupIds) => (enemies?.enemies ?? []).filter((e) => e.active && e.state !== 'DEAD' && groupIds.includes(e.groupId));
  const countAlive = (groupIds) => {
    let n = 0;
    for (const e of enemies?.enemies ?? []) if (e.active && e.state !== 'DEAD' && groupIds.includes(e.groupId)) n += 1;
    return n;
  };
  const bark = (kind, options) => {
    barkN += 1;
    radio.bark(pickGarrickBark(kind, barkN), { speaker: 'SALVAGE CREW', ...options });
  };
  const rigsLeft = () => RIGS.filter((r) => !rigs[r.id]).length;

  // --- The tether ------------------------------------------------------------------------------------------------------
  const tether = createTether({
    shift, shiftModes, player, getNow: () => level.collision.now,
    bounds: { minX: PARK.minX, maxX: PARK.maxX, minZ: -17, maxZ: 15 },
    fallback: () => STEP_START[currentStep().id],
    onCross() {
      crossings += 1;
      sound?.cross?.(false);
      if (countAlive(ALL_GROUPS) > 0 && crossings % 2 === 1) bark('gone', { delay: 0.5, priority: 2 });
    },
    onWarn() {
      if (input?.activeDevice === 'gamepad') input.rumble?.(0.15, 0.4, 120);
      else if (input?.activeDevice === 'touch') input.vibrate?.(20);
    },
    onReturn() {
      sound?.setWhine?.(0);
      sound?.cross?.(true);
      cameraRig?.addShakeTrauma?.(0.22);
      if (countAlive(ALL_GROUPS) > 0 && crossings % 2 === 1) bark('back', { delay: 0.3, priority: 2 });
    },
  });
  /** What makes him Garrick and not Holt. main.js puts Holt back when the level goes. */
  function wearTether() {
    shiftModes?.setMode?.('tether');
    input?.setShiftHoldMode?.(Boolean(shiftModes?.usesHold));
    viewmodel?.setWristDevice?.('tether');
    tether.setEnabled(true);
  }
  function load() {
    weapon?.setAmmo?.(START_ROUNDS.magazine, START_ROUNDS.reserve);
    lastAmmo = weapon?.ammo ?? -1;
  }

  // --- HUD ------------------------------------------------------------------------------------------------------------------
  const home = (text) => (timelineNow() === NOW ? text : 'Colonel, plan the landing.');
  /** Where he is on the gantry: before the first cut, between them, over both. */
  const leg = () => (player.pos.x < CROSSINGS[0].points[1].x - 2 ? 0 : player.pos.x < CROSSINGS[1].points[2].x - 2 ? 1 : 2);
  function getObjectiveLine() {
    if (!active) return '';
    switch (currentStep().id) {
      case 'post':
        return orderTime >= 0 ? 'Colonel, hear the Administrator out.' : 'Colonel, take the east door to the Dig.';
      case 'gallery': {
        const at = leg();
        if (at === 2) return 'Colonel, on to the workshop.';
        if (timelineNow() === THEN) return at ? 'Colonel, through the gate and right.' : 'Colonel, walk past the gap.';
        return at ? 'Colonel, the next one has a turn in it. Shift and walk.' : 'Colonel, the walkway is cut. Shift at the edge and walk.';
      }
      case 'workshop':
        return retreating >= 0 ? 'Colonel, they are falling back. Let them.' : home('Colonel, take the workshop back.');
      case 'stores': {
        const n = rigsLeft();
        return home(n === 1 ? 'Colonel, secure the last tether rig.' : `Colonel, secure the tether rigs. ${n} left.`);
      }
      case 'standoff':
        if (letGo) return '';
        return yielded >= 0 ? 'Colonel, hold your fire.' : home('Colonel, stop Kit Rowan.');
      case 'log':
        return 'Colonel, there is a light on in the pilot\'s room.';
      default:
        return '';
    }
  }
  function nearestRig() {
    let best = null;
    let far = Infinity;
    for (const r of RIGS) {
      if (rigs[r.id]) continue;
      const d = Math.hypot(r.x - player.pos.x, r.z - player.pos.z) + Math.abs(r.y - player.pos.y) * 2;
      if (d < far) {
        far = d;
        best = r;
      }
    }
    return best;
  }
  function getWaypoint() {
    switch (currentStep().id) {
      case 'post':
        return orderTime >= 0 && !read ? [TERMINAL.x, TERMINAL.z] : [GATES[0].x, 0];
      case 'gallery': {
        const at = leg();
        const c = CROSSINGS[Math.min(1, at)];
        if (at === 2) return [TRIGGERS.workshop, 7.5];
        const p = timelineNow() === THEN ? c.points.at(-1) : c.points[0];
        return [p.x, p.z];
      }
      case 'workshop': {
        const e = alive([GROUPS.workshop])[0];
        return e ? [e.pos.x, e.pos.z] : [GATES[1].x, 0];
      }
      case 'stores': {
        const r = nearestRig();
        return r ? [r.x, r.z] : [GATES[2].x, 0];
      }
      case 'standoff':
        return [people.rowan?.pos.x ?? ROWAN.x, people.rowan?.pos.z ?? ROWAN.z];
      case 'log':
        return [CONSOLE.x, CONSOLE.z];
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
    hud.setProgress?.(stepIndex / LAST, 'GARRICK');
  }

  // --- People ---------------------------------------------------------------------------------------------------------------------
  function seat(id, variant, place, yaw) {
    people[id] ??= createPerson({ cast, variant, place, yaw });
    if (!people[id]) delete people[id];
  }
  function send(...ids) {
    for (const id of ids.length ? ids : Object.keys(people)) {
      people[id]?.release();
      delete people[id];
    }
  }
  function tickPeople(dt) {
    const here = timelineNow() === NOW;
    const { hart, rowan } = people;
    hart?.face(player.pos.x, player.pos.z, dt);
    if (rowan && !rowan.leaving) rowan.face(player.pos.x, player.pos.z, dt);
    for (const id of Object.keys(people)) if (!people[id].tick(dt, here)) send(id);
  }

  // --- ORDER SEVEN -------------------------------------------------------------------------------------------------------------------
  function startOrder() {
    orderTime = 0;
    orderNext = 0;
    seat('hart', 'hart', HART, Math.PI);
    seat('brandt', 'brandt', BRANDT, 0);
  }
  function endOrder() {
    orderTime = -1;
    level.setGateOpen('post', true);
    syncHudObjective();
  }
  function updatePost(dt) {
    if (orderTime >= 0) {
      orderTime += dt;
      while (orderNext < ORDER_SCENE.lines.length && orderTime >= ORDER_SCENE.lines[orderNext][1]) {
        const [id] = ORDER_SCENE.lines[orderNext];
        radio.say(id, id.includes('_hart_') ? { at: ORDER_SCENE.at } : {});
        orderNext += 1;
      }
      if (orderTime >= ORDER_SCENE.seconds) endOrder();
    }
    if (!level.isGateOpen('post') && player.pos.x > TRIGGERS.postDoor) {
      level.setGateOpen('post', true); // he has heard enough
      orderTime = -1;
    }
    if (!read && near(player.pos, TERMINAL, 2.3)) {
      read = true;
      hud?.hint?.('Order 7: GARRICK, ROSS. Ration Blocks 11 to 24: not listed.', 6);
    }
    if (player.pos.x > TRIGGERS.gallery) advanceStep();
  }

  // --- Fights -----------------------------------------------------------------------------------------------------------------------------
  const release = (id, { alert = true } = {}) => enemies?.activateGroup(id, { alertPlayer: alert, resetBeforeActivate: true });
  const dropGroups = (ids) => ids.forEach((id) => enemies?.deactivateGroup(id));

  function updateWorkshop(dt) {
    const n = countAlive([GROUPS.workshop]);
    if (retreating < 0 && n <= P.retreatAt) {
      retreating = 0;
      level.setGateOpen('stores', true);
      if (n > 0) {
        enemies?.retreatGroup?.(GROUPS.workshop, WORKSHOP_RETREAT);
        bark('fallback', { priority: 3 });
      }
    }
    if (retreating < 0) return;
    retreating += dt;
    if (n > 0 && retreating < P.retreatLimit) return;
    dropGroups([GROUPS.workshop]);
    advanceStep();
  }
  function updateStores() {
    if (wave === 0 && player.pos.x > TRIGGERS.stores) {
      wave = 1;
      release(GROUPS.storesA);
      bark('contact', { delay: 0.5, priority: 2 });
    }
    if (wave === 1 && countAlive([GROUPS.storesA]) <= 2 && (countAlive([GROUPS.storesA]) <= 1 || rigsLeft() < 3 || stepTime > P.secondHalf)) {
      wave = 2;
      release(GROUPS.storesB);
      bark('flank', { delay: 0.3, priority: 2 });
    }
    if (rigsLeft() === 0) advanceStep();
  }
  function updateStandoff(dt) {
    if (wave === 0) {
      if (player.pos.x <= TRIGGERS.standoff) return;
      wave = 1;
      dropGroups(STORES);
      release(GROUPS.standoff);
      bark('contact', { delay: 0.4, priority: 2 });
    }
    if (letGo) return;
    if (yielded < 0) {
      if (countAlive([GROUPS.standoff]) > 1) return;
      yielded = quietFor = 0;
      enemies?.retreatGroup?.(GROUPS.standoff, ROWAN_EXIT.map(([x, z]) => [x, z]));
      people.rowan?.setHandsUp(true);
      radio.clear();
      radio.say('l8_rowan_coat', { at: { x: ROWAN.x, y: 1.6, z: ROWAN.z } });
      hud?.hint?.('Hold your fire.', 4);
      syncHudObjective();
      return;
    }
    yielded += dt;
    quietFor += dt;
    const close = timelineNow() === NOW && Math.hypot(player.pos.x - ROWAN.x, player.pos.z - ROWAN.z) < P.talk;
    if (yielded < 0.6 || (quietFor < P.cease && !close)) return;
    letGo = true;
    radio.say('l8_garrick_go');
    people.rowan?.leave(ROWAN_EXIT);
    advanceStep();
  }

  // --- Things with a USE prompt -------------------------------------------------------------------------------------------------------------
  function setUsePrompt(text, available) {
    if (text === usePrompt) return;
    usePrompt = text;
    input?.setUseAvailable?.(available);
    if (text) hud?.hint?.(text, Infinity);
    else hud?.clearHint?.();
  }
  /** One press and he stays by it: the work goes on where it stopped if the fight, or the tether, takes him away. */
  function updateRigs(dt) {
    const r = timelineNow() === NOW ? RIGS.find((q) => !rigs[q.id] && near(player.pos, q)) : null;
    if (!r) {
      setUsePrompt('', false);
      return;
    }
    if (work?.id !== r.id) {
      if (useBuffer <= 0) {
        setUsePrompt(`${hints().use} to secure the rig`, true);
        return;
      }
      useBuffer = 0;
      work = { id: r.id, t: 0 };
    }
    work.t += dt;
    setUsePrompt('Securing the rig', false);
    hud?.setProgress?.(Math.min(1, work.t / P.rigSeconds), 'RIG');
    if (work.t < P.rigSeconds) return;
    rigs[r.id] = true;
    work = null;
    level.setRigTaken(r.id, true);
    sound?.rigTaken?.(r);
    events?.emit('pickup', { id: `rig-${r.id}`, kind: 'item', name: 'Tether rig', amount: 1, timeline: NOW });
    setUsePrompt('', false);
    syncHudObjective();
  }
  function updateConsole() {
    const on = timelineNow() === NOW && near(player.pos, CONSOLE);
    setUsePrompt(on ? `${hints().use} to play the log` : '', on);
    if (!on || useBuffer <= 0) return;
    useBuffer = 0;
    startEnding();
  }

  // --- Supplies --------------------------------------------------------------------------------------------------------------------------------
  function resetSupplies() {
    for (const c of CACHES) {
      cachesUsed[c.id] = false;
      level.setCacheUsed(c.id, false);
    }
    pickups?.clearAmmoDrops?.();
    pickups?.setGroupActive('merrow', false);
    pickups?.resetGroup(ARMOR_GROUP, { active: true });
  }
  function updateCaches(tl) {
    for (const c of CACHES) {
      if (cachesUsed[c.id] || c.timeline !== tl || !near(player.pos, c, CACHE_RADIUS)) continue;
      const hurt = player.health < player.maxHealth - 0.5;
      const added = weapon?.restock?.() ?? 0;
      if (added <= 0 && !hurt) continue;
      if (hurt) player.resetHealth();
      cachesUsed[c.id] = true;
      level.setCacheUsed(c.id, true);
      audio?.playAmmoPickup?.();
      events?.emit('pickup', { id: `cache-${c.id}`, kind: 'ammo', smg: added, pistol: 0, restock: true, amount: added, timeline: tl });
      hud?.hint?.(hurt ? 'Company locker: ammunition and first aid.' : 'Company locker: ammunition topped up.', 2.6);
      hud?.sync();
      return;
    }
  }
  /** One gun: an empty one may never be the end. */
  function updateDry(dt) {
    dryFor = weapon?.ammo === 0 && weapon.reserve === 0 ? dryFor + dt : 0;
    if (dryFor < DRY_SECONDS) return;
    dryFor = 0;
    for (const c of CACHES) {
      cachesUsed[c.id] = false;
      level.setCacheUsed(c.id, false);
    }
    hud?.hint?.('The company lockers are open again.', 4);
  }

  // --- His weight: the pistol's tail, the breath, the boots ---------------------------------------------------------------------------------------
  function updateGun() {
    const ammo = weapon?.ammo ?? 0;
    if (lastAmmo >= 0 && ammo === lastAmmo - 1) {
      quietFor = 0;
      sound?.provostTail?.(timelineNow() === NOW);
      if (ammo === 0) sound?.slide?.(false);
    } else if (lastAmmo === 0 && ammo > 0) sound?.slide?.(true);
    lastAmmo = ammo;
    setProvostEmpty?.(ammo === 0);
  }
  function updateBody(dt) {
    const d = Math.hypot(player.pos.x - _last.x, player.pos.z - _last.z);
    _last.x = player.pos.x;
    _last.z = player.pos.z;
    const speed = d / dt;
    if (player.grounded !== false && d < 1) walked += d;
    if (walked > P.stride) {
      walked = 0;
      sound?.step?.(clamp(speed / 7.4, 0.2, 1));
    }
    sprinted = speed > 6 && d < 1 ? Math.min(6, sprinted + dt) : Math.max(0, sprinted - dt * 0.8);
    breathIn -= dt;
    if (sprinted < P.winded || breathIn > 0) return;
    breathOut = !breathOut;
    breathIn = breathOut ? 0.72 : 0.56;
    sound?.breath?.(breathOut, sprinted / 6);
  }
  function updateTether(dt, tl) {
    tether.tick(dt, tl);
    const { left } = tether;
    const warning = timelineNow() === THEN && left > 0 && left <= TETHER.warn;
    if (!tether.shared) sound?.setWhine?.(warning ? 1 - left / TETHER.warn : 0);
    tetherRig?.()?.tick(dt, { left: timelineNow() === THEN ? left / TETHER.seconds : 1, state: warning ? 'warn' : timelineNow() === THEN ? 'active' : 'idle' });
  }
  /** Over the edge of the gantry: back where he last stood, a little the worse for it. */
  function catchFall() {
    if (player.pos.y > FALL_LIMIT) return;
    falls += 1;
    player.applyDamage?.(P.fallDamage, { sourceId: 'fall', timeline: timelineNow() });
    if (player.dead) return;
    setEra(NOW);
    const start = STEP_START[currentStep().id];
    const spot = tether.home ?? start;
    // Half a metre in from where he left it, or the next step is over the edge again.
    const back = spot.x - 0.9;
    const safe = level.collision.now.isSafeLanding(back, spot.y, spot.z, 0.38, 1.8, { maxFloorDrop: TETHER.level }).ok;
    player.teleport(safe ? back : spot.x, spot.y, spot.z, player.yaw, 0, getCollision ? getCollision() : null);
    player.vel?.set?.(0, 0, 0);
    cameraRig?.snap?.(player);
    dipFade = 1;
    hud?.hint?.('You caught the edge. Shift before you step off.', 3);
  }

  // --- Steps ------------------------------------------------------------------------------------------------------------------------------------------
  function enterStep(nextIndex, { load: loading = false, fromCheckpoint = false } = {}) {
    stepIndex = clamp(nextIndex, 0, LAST);
    const { id } = currentStep();
    const rebuild = loading || fromCheckpoint;
    stepTime = 0;
    useBuffer = 0;
    work = null;
    ending = endShown = false;
    endFade = 0;
    wave = 0;
    yielded = retreating = -1;
    letGo = false;
    setUsePrompt('', false);
    if (rebuild) {
      radio.clear();
      dipFade = dryFor = 0;
      orderTime = -1;
      dropGroups(ALL_GROUPS);
      send();
      const saved = fromCheckpoint && lastCheckpoint ? lastCheckpoint : null;
      const sp = saved?.spawn ?? STEP_START[id];
      applyTimeline(NOW, { renderNow: false });
      player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
      cameraRig?.snap?.(player);
      Object.assign(_last, { x: sp.x, z: sp.z });
      tether.setEnabled(true);
      GATES.forEach((g, i) => level.setGateOpen(g.id, [AT.gallery, AT.stores, AT.standoff, AT.log][i] <= stepIndex, { immediate: true }));
      for (const r of RIGS) {
        rigs[r.id] = stepIndex > AT.stores;
        level.setRigTaken(r.id, rigs[r.id]);
      }
      lighting?.setZone?.(garrickZoneFor(player.pos.x));
      lighting?.invalidateShadows?.();
      resetSupplies();
      load();
    }
    if (id === 'post') read = false;
    if (id === 'gallery') orderTime = -1;
    if (id === 'workshop') {
      send('hart', 'brandt');
      release(GROUPS.workshop, { alert: false });
    }
    if (id === 'standoff') {
      level.setGateOpen('standoff', true);
      seat('rowan', 'rowan', ROWAN, -Math.PI / 2);
      if (countAlive(STORES) > 0) bark('fallback', { priority: 2 });
    }
    if (id === 'log') level.setGateOpen('log', true);
    if (!fromCheckpoint) checkpoint();
    const c = CALLOUTS[id];
    if (c?.banner) hud?.banner?.(c.banner[0], c.banner[1]);
    for (const [line, delay] of c?.radio ?? []) radio.say(line, { delay, ...(line.includes('_rowan_') ? { at: { x: ROWAN.x, y: 2, z: ROWAN.z } } : {}) });
    syncHudObjective();
    hud?.sync();
    return getState();
  }
  const advanceStep = () => enterStep(stepIndex + 1);

  // --- The scenes ----------------------------------------------------------------------------------------------------------------------------------------
  function onSceneEvent(id) {
    if (id === 'feed_cross') sound?.cross?.(true); // Holt goes out on the tone that should bring him home
    else if (id === 'log_play') sound?.setTape?.(true, CONSOLE);
    else if (id === 'log_cut') sound?.setTape?.(false, CONSOLE);
    else if (id === 'load_pistol') sound?.loadPistol?.();
  }
  function playIntro() {
    if (cutscenes?.canPlay?.(INTRO_ID)) {
      scene = INTRO_ID;
      radio.clear();
      if (cutscenes.play(INTRO_ID, { onEnd: endIntro, onEvent: onSceneEvent })) return;
      scene = '';
    }
    startOrder();
  }
  /** Ended or skipped: the mission starts as if there had been no scene. */
  function endIntro() {
    if (scene !== INTRO_ID) return;
    scene = '';
    if (!active) return;
    setEra(NOW);
    lighting?.setZone?.(garrickZoneFor(player.pos.x));
    stepTime = 0;
    startOrder();
    syncHudObjective();
  }
  function startEnding() {
    ending = true;
    dipFade = 0;
    setUsePrompt('', false);
    hud?.clearHint?.();
    dropGroups(ALL_GROUPS);
    send();
    radio.clear();
    if (cutscenes?.canPlay?.(OUTRO_ID)) {
      scene = OUTRO_ID;
      if (!cutscenes.play(OUTRO_ID, { onEnd: endOutro, onEvent: onSceneEvent })) scene = '';
    }
    syncHudObjective();
  }
  function endOutro() {
    if (scene === OUTRO_ID) {
      scene = '';
      sound?.quiet?.();
    }
    if (!active || !ending || endShown) return;
    endFade = 1;
    showEnd();
  }
  /** A load, a restart or leaving the level: the scene goes without its ending. */
  function dropScene() {
    if (!scene) return;
    scene = '';
    cutscenes?.cancel?.();
    sound?.quiet?.();
  }
  function showEnd() {
    endShown = true;
    onComplete?.({ ...runStats, seconds: Math.round(runStats.seconds) });
  }
  function tickCinematic(dt) {
    if (active && dt > 0) sound?.tick?.(dt);
  }

  // --- The tick -------------------------------------------------------------------------------------------------------------------------------------------------
  function tick(dt, cmd = null) {
    if (!active || !player || scene) return;
    lighting?.setZone?.(garrickZoneFor(player.pos.x));
    if (player.dead) {
      setUsePrompt('', false);
      sound?.setWhine?.(0);
      return;
    }
    if (cmd?.usePressed) useBuffer = USE_BUFFER_SECONDS;
    if (dt <= 0) return;
    stepTime += dt;
    if (!endShown) runStats.seconds += dt;
    if (dipFade > 0) dipFade = Math.max(0, dipFade - dt / 0.9);
    sound?.tick?.(dt);
    if (ending) {
      if (!endShown && (endFade = Math.min(1, endFade + dt / END_FADE_SECONDS)) >= 1) showEnd();
      return;
    }
    radio.tick(dt);
    updateTether(dt, timelineNow());
    catchFall();
    if (player.dead) return;
    updateGun();
    updateBody(dt);
    updateDry(dt);
    updateCaches(timelineNow());
    tickPeople(dt);
    switch (currentStep().id) {
      case 'post':
        updatePost(dt);
        break;
      case 'gallery':
        if (timelineNow() === NOW && player.pos.x > TRIGGERS.workshop) advanceStep();
        break;
      case 'workshop':
        updateWorkshop(dt);
        break;
      case 'stores':
        updateRigs(dt);
        updateStores();
        break;
      case 'standoff':
        updateStandoff(dt);
        break;
      case 'log':
        updateConsole();
        break;
      default:
    }
    if (ending) return;
    useBuffer = Math.max(0, useBuffer - dt);
    const now = device();
    syncHudObjective(now !== lastDevice);
    lastDevice = now;
  }

  // --- Checkpoints --------------------------------------------------------------------------------------------------------------------------------------------------
  function checkpoint(customSpawn = null) {
    const s = currentStep();
    lastCheckpoint = {
      version: 1, missionId: MISSION_ID, sectionId: s.sectionId, stepId: s.id, stepIndex, checkpointNumber: stepIndex, timeline: NOW,
      spawn: cloneSpawn(customSpawn ?? STEP_START[s.id]), savedAt: Date.now(),
    };
    try {
      window.localStorage.setItem(GARRICK_CHECKPOINT_KEY, JSON.stringify(lastCheckpoint));
    } catch {
      // Storage can be blocked; the checkpoint still works for this page.
    }
    return { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } };
  }
  function readCheckpoint() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(GARRICK_CHECKPOINT_KEY) || 'null');
      const idx = raw ? indexOf(raw.stepId) : -1;
      if (idx < 0) return null;
      const good = isGarrickX(raw.spawn?.x) && level.collision.now.isSafeLanding(raw.spawn.x, raw.spawn.y ?? 0, raw.spawn.z, 0.38, 1.8, { maxFloorDrop: 0.6 }).ok;
      return { ...raw, stepIndex: idx, timeline: NOW, spawn: cloneSpawn(good ? raw.spawn : STEP_START[raw.stepId]) };
    } catch {
      return null;
    }
  }
  function clearCheckpoint() {
    lastCheckpoint = null;
    try {
      window.localStorage.removeItem(GARRICK_CHECKPOINT_KEY);
    } catch {
      // Ignore storage errors.
    }
    return true;
  }

  // --- Lifecycle ------------------------------------------------------------------------------------------------------------------------------------------------------
  function wake() {
    active = true;
    enemies?.deactivateGroup('merrow');
    wearTether();
    audio?.preloadVoices?.(GARRICK_VOICE_IDS);
  }
  function start({ fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
    dropScene();
    if (fresh) cutscenes?.reset?.();
    wake();
    falls = crossings = 0;
    radio.reset();
    Object.assign(runStats, { seconds: 0, kills: 0, shifts: 0, deaths: 0 });
    if (fresh) clearCheckpoint();
    const saved = useSavedCheckpoint && !fresh ? readCheckpoint() : null;
    lastCheckpoint = saved;
    if (saved) player.refillArmor();
    else player.resetArmor();
    enterStep(saved ? saved.stepIndex : 0, { load: true, fromCheckpoint: Boolean(saved) });
    if (is('post')) playIntro();
    syncHudObjective();
    if (renderNow) post?.render(1 / 60);
    return getState();
  }
  function stop({ restoreSandbox = true } = {}) {
    dropScene();
    active = false;
    radio.clear();
    dipFade = endFade = 0;
    ending = false;
    orderTime = -1;
    setUsePrompt('', false);
    send();
    sound?.quiet?.();
    tether.setEnabled(false);
    dropGroups(ALL_GROUPS);
    pickups?.setGroupActive(ARMOR_GROUP, false);
    pickups?.clearAmmoDrops?.();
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
    if (idx === AT.post) startOrder();
    if (renderNow) post?.render(1 / 60);
    return { ok: true, state: getState() };
  }
  /** Debug: finishes the current step as if it had been played. On the last one that is the ending. */
  function completeStep({ renderNow = true } = {}) {
    if (!active) return { ok: false, reason: 'Mission is not active', state: getState() };
    if (is('log')) {
      if (!ending) startEnding();
    } else enterStep(stepIndex + 1, { load: true });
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
    wearTether(); // a respawn puts the shift back to a plain tap first
    events?.emit('playerRespawned', { health: player.health, maxHealth: player.maxHealth, spawn: { ...cp.spawn }, timeline: NOW, checkpoint: { ...cp, spawn: { ...cp.spawn } } });
    enterStep(cp.stepIndex, { fromCheckpoint: true });
    if (is('post')) startOrder();
    return true;
  }
  const unsubs = [
    shift?.on?.('shift', () => {
      if (active) runStats.shifts += 1;
    }),
    events?.on?.('kill', () => {
      if (!active) return;
      runStats.kills += 1;
      if (countAlive(ALL_GROUPS) > 0 && runStats.kills % 2 === 1) bark('down', { delay: 0.3 });
    }),
  ];

  /** What the music director should do: 'off', 'auto' (by nearby fighting) or 'climax'. */
  function getMusic() {
    if (ending || is('post') || is('log') || letGo || yielded >= 0) return 'off';
    return 'auto';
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
      order: orderTime < 0 ? null : r2(orderTime),
      listRead: read,
      tether: { left: r2(tether.left), shared: tether.shared, home: tether.home },
      gates: Object.fromEntries(GATES.map((g) => [g.id, Boolean(level.isGateOpen(g.id))])),
      rigs: { ...rigs },
      rigsLeft: rigsLeft(),
      work: work ? { ...work } : null,
      wave,
      remaining: countAlive(ALL_GROUPS),
      yielded: yielded >= 0,
      letGo,
      people: Object.keys(people),
      falls,
      usePrompt,
      scene,
      cachesUsed: { ...cachesUsed },
      spokenLines: [...radio.spoken],
      runStats: { ...runStats, seconds: Math.round(runStats.seconds) },
      ending,
      endShown,
      endFade: r2(endFade),
      checkpointKey: GARRICK_CHECKPOINT_KEY,
      checkpoint: lastCheckpoint ? { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } } : null,
      steps: GARRICK_STEPS.map((x) => x.id),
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
    tickDriving() {},
    applyCamera() {},
    tickCinematic,
    dispose() {
      dropScene();
      send();
      tether.dispose();
      for (const off of unsubs) off?.();
    },
  };
}
