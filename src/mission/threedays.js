/**
 * Mission controller for Level 11, THREE DAYS (geometry in world/threedays, script in threedaysLines.js and
 * cinematics/threedaysScenes.js). Same surface as the missions before it. There is no enemy and no fight, the cuff is dead,
 * and nothing here ever waits for a recording.
 *   1. The park: four hundred people on wet grass, and a quarrel he may listen to or walk away from.
 *   2. Ines, and the way through the town and over the bridge.
 *   3. Her office. He finds the date by looking out of the window, or is told it.
 *   4. The top of the barrier at dusk, a signal pistol, the last lines. It fades while he still walks about.
 */
import { FLARE, launch, wouldCover } from '../world/threedays/flare.js';
import { createCompanion } from '../world/threedays/companions.js';
import {
  BEACON_AT, FALL_LIMIT, HIDDEN_DATE, HOURS, INES_PATH, LOOK, OFFICE, OFFICE_EXIT, ORIGIN_X, PEOPLE, RAIL_PATH, SATO_DESK, SPAWNS, THEN, THEN_DATE, TRAM_BOARD, TRIGGERS, X,
  inOffice, isThreedaysX, safeSpot, threedaysZoneFor,
} from '../world/threedays/layout.js';
import { L11_ARGUE } from '../cinematics/threedaysScenes.js';
import { createRadioQueue } from './radioQueue.js';
import { THREEDAYS_BARKS, THREEDAYS_LINES, THREEDAYS_VOICE_IDS, WAIT_LINES } from './threedaysLines.js';

export const THREEDAYS_CHECKPOINT_KEY = 'sh-threedays-checkpoint';
const MISSION_ID = 'threedays';
const INTRO_ID = 'l11_intro';
const BRIDGE_ID = 'l11_bridge';
const EYE = 1.62;

/** Pacing, in seconds unless it says otherwise. */
export const THREEDAYS_PACING = Object.freeze({
  walk: 5.4, sprint: 6.4,
  slow: 3.2, // his walk in the park and in the office
  lost: 60, // away from Ines this long, and she says something
  lostRange: 26, // metres
  officeLimit: 110, // the date is said by now even if he never goes in
  afterDate: 3,
  gift: 1.6, // from her words to the pistol in his hand
  giftWait: 30, // or she gives it to him wherever he stands
  riverwatch: 100, // the last lines come by themselves after this
  beforeFade: 12, // after Brandt's last line
  fade: 9,
  reload: 0.7, // the spent case comes out, then the next flare goes in
  answer: 3.2,
});
const P = THREEDAYS_PACING;

const step = (id, label, sectionId, sectionTitle) => Object.freeze({ id, label, sectionId, sectionTitle });
export const THREEDAYS_STEPS = Object.freeze([
  step('park', 'walk through the park', 'l11-park', 'Riverside Park'),
  step('argue', 'go on to the gate', 'l11-park', 'Riverside Park'),
  step('meet_ines', 'meet Ines Moreau', 'l11-park', 'Riverside Park'),
  step('street', 'walk with Ines', 'l11-street', 'Harbour Street'),
  step('bridge', 'cross the bridge', 'l11-bridge', 'Harbour Bridge'),
  step('office', 'see the readings', 'l11-office', 'Barrier Office'),
  step('barrier', 'walk out on the barrier', 'l11-barrier', 'The Barrier'),
  step('ending', 'stay a while', 'l11-barrier', 'The Barrier'),
]);
const LAST = THREEDAYS_STEPS.length - 1;
const AT = Object.freeze(Object.fromEntries(THREEDAYS_STEPS.map((s, i) => [s.id, i])));
const ALIASES = Object.freeze({
  'l11-park': 'park', camp: 'park', meet: 'meet_ines', ines: 'meet_ines', 'l11-street': 'street', 'l11-bridge': 'bridge', 'l11-office': 'office', board: 'office',
  'l11-barrier': 'barrier', beacon: 'barrier', rail: 'ending', end: 'ending',
});
export const STEP_START = Object.freeze({
  park: SPAWNS.park, argue: SPAWNS.argue, meet_ines: SPAWNS.meet, street: SPAWNS.street, bridge: SPAWNS.bridge, office: SPAWNS.office, barrier: SPAWNS.barrier, ending: SPAWNS.ending,
});
const OBJECTIVES = Object.freeze({
  park: 'Walk.', argue: 'Walk.', meet_ines: 'Somebody is waiting at the gate.', street: 'Walk with Ines.', bridge: 'Cross the bridge with Ines.',
  office: "See the readings in Ines's office.", barrier: 'Walk out on the barrier with Ines.', ending: '',
});

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const r2 = (n) => Math.round(n * 100) / 100;

export function createThreedaysMission({
  level, player, cameraRig, weapon, enemies = null, pickups = null, shift = null, hud = null, lighting = null, post = null, time = null, audio = null, events = null, input = null,
  applyTimeline = null, getTimeline = null, getCollision = null, onComplete = null, cutscenes = null,
  shiftModes = null, cast = null, sound = null, flareFx = null, viewmodel = null, setBeaconOpen = null, setLowered = null, settings = null, card = null, createBody = createCompanion,
}) {
  const acquire = (variant) => enemies?.acquireActor?.(variant) ?? cast?.acquireActor?.(variant) ?? null;
  const release = (actor) => (enemies?.releaseActor ?? cast?.releaseActor)?.(actor);
  const people = Object.fromEntries([['ines', 'ines'], ['nell', 'nell'], ['sato', 'sato'], ['brandt', 'brandt'], ['okafor', 'okafor']].map(([id, variant]) => [id, createBody({ id, variant, acquire, release })]));
  const { ines, nell, sato, brandt, okafor } = people;
  const radio = createRadioQueue({ lines: THREEDAYS_LINES, hud, audio });

  let active = false;
  let stepIndex = 0;
  let stepTime = 0;
  let lastCheckpoint = null;
  let scene = '';
  let dipFade = 0;
  let endFade = 0;
  let ending = false; // the fade has begun
  let endShown = false;
  let clickSeen = false; // the shift modes have answered this press themselves
  let dated = false; // the date has been said
  let quarrel = -1; // seconds into REAL OR TRAP, -1 before it
  let quarrelAt = 0;
  let met = false;
  let crossed = false;
  let officeTime = 0;
  let looked = 0;
  let found = false; // by himself
  let dateAt = -1; // stepTime when the date was said
  let lostFor = 0;
  let nudges = 0;
  let giftIn = -1;
  let lastLines = -1; // seconds into the last talk
  let spokenAt = -1; // when Brandt had finished
  let speaker = null;
  let speakerFor = 0;
  let quip = -1; // seconds since the first half of a bark pair
  let quipNext = null;
  let barkIn = 5;
  const heard = new Set();
  const flares = { given: false, loaded: 0, left: 0, fired: 0, lowered: false, lower: 0, reloadIn: -1, open: 0, answerIn: -1, airborne: 0 };
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0, clicks: 0 };
  const unsubs = [];

  const currentStep = () => THREEDAYS_STEPS[stepIndex];
  const is = (id) => stepIndex === AT[id];
  const lx = () => player.pos.x - ORIGIN_X;
  const collision = () => (getCollision ? getCollision() : level.collision.then);

  // --- HUD ------------------------------------------------------------------------------------------------------------
  function getObjectiveLine() {
    if (!active || ending) return '';
    return lostFor > P.lost ? 'Ines is waiting for you.' : OBJECTIVES[currentStep().id];
  }
  function getWaypoint() {
    if (!active || ending) return null;
    if (stepIndex <= AT.argue) return [X(82), 0];
    if (is('ending')) return null;
    if (is('office') && !dated) return [(OFFICE.minX + OFFICE.maxX) / 2, -4];
    return [ines.pos.x, ines.pos.z];
  }
  let shown = null;
  function syncHud(force = false) {
    if (!hud) return;
    const wp = getWaypoint();
    hud.setWaypoint?.(wp ? wp[0] : NaN, wp ? wp[1] : NaN);
    const line = getObjectiveLine();
    if (!force && line === shown) return;
    shown = line;
    hud.setMissionActive?.(active);
    if (!active) return;
    hud.setObjective?.(line, { kicker: currentStep().sectionTitle.toUpperCase(), visible: Boolean(line) });
    hud.setProgress?.(stepIndex / LAST, 'THREE DAYS');
  }
  function setDated(on) {
    dated = on;
    hud?.setThenDate?.(on ? THEN_DATE : HIDDEN_DATE);
    sound?.setDrone?.(on && !ending ? 1 : 0);
  }

  // --- Talk ---------------------------------------------------------------------------------------------------------------
  const VOICES = { 'INES MOREAU': ines, 'NELL PRYCE': nell, 'DR SATO': sato, 'SPC BRANDT': brandt, 'CPL OKAFOR': okafor };
  function speaks(name) {
    speaker = VOICES[name] ?? null;
    speakerFor = 5;
  }
  function say(id, options = {}) {
    const who = VOICES[THREEDAYS_LINES[id].speaker];
    return radio.say(id, { at: who?.present ? { x: who.pos.x, y: EYE, z: who.pos.z } : null, ...options });
  }
  /** REAL OR TRAP, in place. He hears as much of it as the distance leaves, and it goes on without him. */
  function tickQuarrel(dt) {
    if (quarrel < 0) return;
    quarrel += dt;
    const k = 1 - clamp((gap(player.pos, TRIGGERS.quarrel) - TRIGGERS.quarrel.full) / (TRIGGERS.quarrel.none - TRIGGERS.quarrel.full), 0, 1);
    const line = L11_ARGUE.subtitles[quarrelAt];
    if (line && quarrel >= line.t) {
      quarrelAt += 1;
      speaks(line.speaker);
      if (k > 0.02) {
        audio?.playVoice?.(line.voice, { volume: k, at: { x: speaker.pos.x, y: EYE, z: speaker.pos.z } });
        if (k > 0.2) {
          hud?.radio?.(line.speaker, line.text, line.dur + 0.6);
          heard.add(line.voice);
        }
      }
    }
    if (quarrel >= L11_ARGUE.length) quarrel = -2;
  }
  /** Two voices on the way past, text only. Never over anybody with a name. */
  function tickBarks(dt) {
    if (quip >= 0) {
      quip += dt;
      if (quip > 2.7) {
        const [who, text] = quipNext;
        quip = -1;
        radio.bark(text, { speaker: who, expires: 2.5 });
      }
      return;
    }
    barkIn -= dt;
    if (barkIn > 0 || !radio.quiet || (quarrel >= 0 && gap(player.pos, TRIGGERS.quarrel) < 18)) return;
    const near = THREEDAYS_BARKS.find((b, i) => !heard.has(i) && Math.hypot(X(b.x) - player.pos.x, b.z - player.pos.z) < 7.5);
    if (!near) return;
    heard.add(THREEDAYS_BARKS.indexOf(near));
    const [who, text] = near.lines[0];
    radio.bark(text, { speaker: who, expires: 2.5 });
    quip = 0;
    quipNext = near.lines[1];
    barkIn = 7;
  }

  // --- The cuff -------------------------------------------------------------------------------------------------------------
  function deadClick() {
    runStats.clicks += 1;
    runStats.shifts = runStats.clicks; // the card has one place for it
    if (!clickSeen) {
      sound?.click?.();
      if (input?.activeDevice === 'gamepad') input.rumble?.(0, 0.25, 40);
      else if (input?.activeDevice === 'touch') input.vibrate?.(8);
    }
    if (runStats.clicks === 1 && stepIndex < AT.ending) say('l11_sato_click', { delay: 0.7 });
  }

  // --- The pistol --------------------------------------------------------------------------------------------------------------
  function give({ quiet = false } = {}) {
    flares.given = true;
    Object.assign(flares, { loaded: 1, left: FLARE.count - 1, reloadIn: -1 });
    weapon?.setUnlocked?.(['beacon']);
    weapon?.setAmmo?.(1, FLARE.count - 1);
    flares.lowered = false;
    if (quiet) return;
    viewmodel?.playDraw?.(0.45);
    audio?.playWeaponPickup?.();
    hud?.hint?.('Beacon-3. Three flares. Aim at the sky.', 4);
  }
  function takeAway() {
    Object.assign(flares, { given: false, loaded: 0, left: 0, fired: 0, lowered: false, lower: 0, reloadIn: -1, open: 0, answerIn: -1, airborne: 0 });
    weapon?.setUnlocked?.([]);
    flareFx?.clear?.();
    lighting?.setBlastLight?.(null, 0);
    level.setFlare?.(null, 0);
    level.setAnswer?.(false);
    setBeaconOpen?.(0, false);
    setLowered?.(0);
    flying.length = 0;
  }
  const flying = [];
  function onFired() {
    if (!active || !flares.given) return;
    flares.fired += 1;
    flares.loaded = 0;
    flares.reloadIn = flares.left > 0 ? P.reload : -1;
    flares.answerIn = FLARE.climb + P.answer;
    const shot = launch({ x: player.pos.x, y: player.pos.y + EYE, z: player.pos.z }, player.yaw ?? 0, player.pitch ?? 0);
    flareFx?.launch?.(shot);
    flying.push({ t: 0 });
    sound?.shot?.();
  }
  function tickPistol(dt) {
    const light = flareFx?.tick?.(dt) ?? null;
    if (light) {
      lighting?.setBlastLight?.(light.k > 0 ? light : null, light.k * 1.6, '#ff6a34');
      level.setFlare?.(light, light.k);
    }
    for (const f of flying) {
      if (f.t < FLARE.climb && f.t + dt >= FLARE.climb) sound?.burst?.(Boolean(settings?.state?.reducedFlash));
      f.t += dt;
    }
    while (flying.length && flying[0].t > FLARE.climb + FLARE.drift) flying.shift();
    flares.airborne = flying.length;
    if (flares.answerIn > 0 && (flares.answerIn -= dt) <= 0) {
      level.setAnswer?.(true);
      sound?.answer?.(flares.fired, player.pos);
    }
    if (!flares.given) return;
    const reloading = Boolean(weapon?.reloading);
    // Towards somebody he lowers it, and then the trigger finds nothing under it.
    const cover = wouldCover({ x: player.pos.x, y: player.pos.y + EYE, z: player.pos.z }, player.yaw ?? 0, player.pitch ?? 0, Object.values(people).filter((p) => p.present).map((p) => p.pos));
    if (!flares.lowered && !reloading) {
      flares.loaded = weapon?.ammo ?? flares.loaded;
      flares.left = weapon?.reserve ?? flares.left;
    }
    if (cover !== flares.lowered && !reloading) {
      flares.lowered = cover;
      if (cover) weapon?.setAmmo?.(0, 0);
      else weapon?.setAmmo?.(flares.loaded, flares.left);
    }
    const to = flares.lowered ? 1 : 0;
    flares.lower += Math.sign(to - flares.lower) * Math.min(Math.abs(to - flares.lower), dt * 4.5);
    setLowered?.(flares.lower * flares.lower * (3 - 2 * flares.lower));
    if (flares.reloadIn > 0 && !flares.lowered && (flares.reloadIn -= dt) <= 0) weapon?.startReload?.();
    const open = reloading ? 1 : 0;
    flares.open += Math.sign(open - flares.open) * Math.min(Math.abs(open - flares.open), dt * 5);
    setBeaconOpen?.(flares.open, reloading);
  }

  // --- The walk with Ines --------------------------------------------------------------------------------------------------------
  /** She keeps ahead of him, slows for him, and stops and turns round when he falls behind. */
  function pace(who, ahead = 3.5, patience = 9) {
    const far = gap(who.pos, player.pos);
    const isAhead = who.pos.x > player.pos.x - 1;
    if (!isAhead) return clamp(2 + far * 0.35, 2.4, 5.6);
    if (far > patience) return 0;
    return clamp(1.5 + (ahead + 2.5 - far) * 0.9, 1.3, 5);
  }
  function tickPeople(dt) {
    speakerFor -= dt;
    if (speakerFor <= 0) speaker = null;
    const head = { x: player.pos.x, y: player.pos.y + EYE, z: player.pos.z };
    const told = radio.onAir && THREEDAYS_LINES[radio.onAir];
    if (told) speaks(told.speaker);
    for (const who of Object.values(people)) {
      if (!who.present) continue;
      const near = gap(who.pos, player.pos) < 9;
      let speed = 0;
      if (who === ines) speed = is('office') || is('ending') ? 2.1 : pace(ines);
      else if (who === sato) speed = sato.walking ? clamp(1.2 + (gap(sato.pos, ines.pos) - 2.2) * 0.9, 0, 5.4) : 0;
      // Listeners look at whoever talks, the one who talks looks at him.
      const eyes = speaker && speaker !== who && gap(speaker.pos, who.pos) < 12 ? { x: speaker.pos.x, y: EYE, z: speaker.pos.z } : near ? head : null;
      if (!who.walking || speed === 0) {
        if (who === ines && near) who.face(player.pos.x, player.pos.z);
        else if (who === ines && who.walking) who.face(player.pos.x, player.pos.z);
      }
      who.tick(dt, speed, eyes);
    }
  }
  function tickLost(dt) {
    const alone = stepIndex >= AT.street && stepIndex <= AT.barrier && gap(player.pos, ines.pos) > P.lostRange;
    lostFor = alone ? lostFor + dt : 0;
    const calls = (t) => Math.floor((t - P.lost) / 25); // at 60 s, and every 25 s after that
    if (lostFor < P.lost || calls(lostFor) === calls(lostFor - dt)) return;
    radio.bark(WAIT_LINES[nudges % WAIT_LINES.length], { speaker: 'INES MOREAU', priority: 3, expires: 6 });
    nudges += 1;
  }

  // --- Steps ------------------------------------------------------------------------------------------------------------------------
  const from = (path, x) => path.filter((p) => p.x > x + 0.5);
  /** Everybody where the step has them. Played into, nobody jumps: only who is missing is put somewhere. */
  function stage(load) {
    const s = stepIndex;
    const put = (who, at, pose) => (load || !who.present) && who.appear(at, pose);
    if (s <= AT.meet_ines) {
      put(nell, s === AT.meet_ines ? PEOPLE.nellGate : PEOPLE.nell, 'stand');
      put(sato, PEOPLE.sato, 'holdPapers');
      put(ines, PEOPLE.ines, 'holdPapers');
    }
    if (s <= AT.street) {
      put(brandt, PEOPLE.brandt, 'stand');
      put(okafor, PEOPLE.okafor, 'stand');
    }
    if (s === AT.street || s === AT.bridge) {
      const start = STEP_START[THREEDAYS_STEPS[s].id];
      put(ines, { x: start.x + 3, z: start.z, yaw: Math.PI / 2 });
      put(sato, { x: start.x - 2, z: start.z + 1.4, yaw: Math.PI / 2 }, 'holdPapers');
      if (load) {
        ines.go(from(INES_PATH, start.x + 3));
        sato.go(from(INES_PATH, start.x + 3));
      }
    }
    if (s === AT.office) {
      put(ines, { x: X(356), z: 2, yaw: Math.PI / 2 });
      put(sato, { x: X(353), z: 3, yaw: Math.PI / 2 }, 'holdPapers');
      ines.go(from(INES_PATH, Math.min(ines.pos.x, X(372.5))));
      sato.go([...from(INES_PATH, Math.min(sato.pos.x, X(372.5))).slice(0, -1), SATO_DESK]);
      brandt.leave();
      okafor.leave();
      nell.leave();
    }
    if (s >= AT.barrier) {
      nell.leave();
      brandt.appear(PEOPLE.brandtRail, 'leanRail');
      okafor.appear(PEOPLE.okaforRail, 'leanRail');
      if (load) {
        ines.appear(s === AT.ending ? { ...RAIL_PATH[1], yaw: Math.PI / 2 } : { x: X(390), z: 3, yaw: Math.PI / 2 });
        sato.appear({ x: X(383), z: 5, yaw: Math.PI / 2 }, 'holdPapers');
      }
      if (s === AT.barrier) {
        ines.go(load ? OFFICE_EXIT.slice(2) : OFFICE_EXIT);
        sato.go(load ? [{ x: X(447), z: -3 }] : [...OFFICE_EXIT.slice(0, 3), { x: X(447), z: -3 }]);
      } else ines.go(from(RAIL_PATH, ines.pos.x));
    }
  }
  function enterStep(index, { load = false, fromCheckpoint = false } = {}) {
    stepIndex = clamp(index, 0, LAST);
    stepTime = 0;
    lostFor = 0;
    const { id } = currentStep();
    if (load || fromCheckpoint) {
      radio.clear();
      Object.assign(runStats, { kills: 0 });
      ending = endShown = false;
      endFade = 0;
      dipFade = 1;
      quarrel = stepIndex > AT.argue ? -2 : -1;
      quarrelAt = 0;
      met = stepIndex > AT.meet_ines;
      crossed = stepIndex > AT.bridge;
      officeTime = looked = 0;
      found = false;
      giftIn = lastLines = spokenAt = dateAt = -1;
      quip = -1;
      takeAway();
      setDated(stepIndex > AT.office);
      const sp = STEP_START[id];
      player.teleport?.(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, collision());
      cameraRig?.snap?.(player);
      if (stepIndex === AT.ending) give({ quiet: true });
    }
    stage(load || fromCheckpoint);
    level.setHour?.(HOURS[id], { immediate: load || fromCheckpoint });
    const slow = stepIndex <= AT.meet_ines;
    capSpeed(slow);
    if (id === 'argue' && quarrel === -1) quarrel = 0;
    if (id === 'office') hud?.banner?.('BARRIER OFFICE', 'GATE 4  GATE 5  HARBOUR', 3);
    if (id === 'street') hud?.banner?.('HARBOUR STREET', 'MERROW', 3);
    if (!fromCheckpoint) checkpoint();
    syncHud(true);
  }
  const advance = () => enterStep(stepIndex + 1);
  let capped = null;
  function capSpeed(slow) {
    if (capped === slow) return;
    capped = slow;
    player.setSpeedCap?.({ walk: slow ? P.slow : P.walk, sprint: P.sprint, slide: false });
  }

  function finishBridge() {
    if (crossed) return;
    crossed = true;
    const sp = SPAWNS.far;
    player.teleport?.(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, collision());
    cameraRig?.snap?.(player);
    ines.appear({ x: X(345), z: 1.2, yaw: Math.PI / 2 });
    sato.appear({ x: X(338), z: 0, yaw: Math.PI / 2 }, 'holdPapers');
    ines.go(from(INES_PATH, X(346)));
    sato.go(from(INES_PATH, X(346)));
  }
  function onHook(id) {
    if (id === 'bark') sound?.bark?.({ x: X(20), y: 0.5, z: 6 });
    if (id === 'far_end') finishBridge();
  }
  function playBridge() {
    if (crossed || scene || !cutscenes?.canPlay?.(BRIDGE_ID)) return;
    scene = BRIDGE_ID;
    ines.leave(); // the scene brings its own two
    sato.leave();
    radio.clear();
    const ok = cutscenes.play(BRIDGE_ID, {
      onEvent: onHook,
      onEnd() {
        scene = '';
        if (active) finishBridge();
      },
    });
    if (ok) return;
    scene = '';
    stage(true);
  }
  function playIntro() {
    if (!cutscenes?.canPlay?.(INTRO_ID)) return;
    scene = INTRO_ID;
    dipFade = 0;
    if (!cutscenes.play(INTRO_ID, { onEvent: onHook, onEnd: () => (scene = '') })) scene = '';
  }
  function dropScene() {
    if (!scene) return;
    scene = '';
    cutscenes?.cancel?.();
  }

  // --- The office --------------------------------------------------------------------------------------------------------------------
  function looksAtBoard(dt) {
    const eye = { x: player.pos.x, y: player.pos.y + EYE, z: player.pos.z };
    const d = { x: TRAM_BOARD.x - eye.x, y: TRAM_BOARD.y - eye.y, z: TRAM_BOARD.z - eye.z };
    const far = Math.hypot(d.x, d.y, d.z);
    const [yaw, pitch] = [player.yaw ?? 0, player.pitch ?? 0];
    const cos = (-Math.sin(yaw) * Math.cos(pitch) * d.x + Math.sin(pitch) * d.y - Math.cos(yaw) * Math.cos(pitch) * d.z) / far;
    // Only its face counts, and only with nothing but glass between.
    const clear = eye.x > TRAM_BOARD.x + 1 && far < LOOK.range && cos > LOOK.cos && (inOffice(eye.x, eye.z) || eye.x < OFFICE.minX);
    looked = clear ? looked + dt : Math.max(0, looked - dt * 2);
    return looked >= LOOK.seconds;
  }
  function tickOffice(dt) {
    const inside = inOffice(player.pos.x, player.pos.z);
    capSpeed(inside);
    if (inside) {
      officeTime += dt;
      if (dateAt < 0 && !dated && officeTime > 1.5 && ines.pos.x < X(375) && !radio.spoken.has('l11_ines_gate4')) say('l11_ines_gate4') && say('l11_ines_monday', { delay: 6 });
    }
    if (dateAt < 0 && !dated) {
      const seen = looksAtBoard(dt);
      if (!seen && officeTime < LOOK.wait && stepTime < P.officeLimit) return;
      found = seen;
      dateAt = stepTime;
      radio.clear();
      sato.face(player.pos.x, player.pos.z);
      say('l11_sato_fifteenth', { delay: 0.8 });
      say('l11_sato_week', { delay: 4.2 });
    }
    if (!dated && radio.spoken.has('l11_sato_fifteenth')) setDated(true);
    if (dated && radio.spoken.has('l11_sato_week') && radio.quiet && stepTime > dateAt + 7 + P.afterDate) advance();
  }

  // --- The end ------------------------------------------------------------------------------------------------------------------------
  function tickEnding(dt) {
    lastLines += dt;
    if (ending) {
      endFade = Math.min(1, endFade + dt / P.fade);
      if (endFade >= 1 && !endShown) {
        endShown = true;
        sound?.quiet?.();
        setLowered?.(0);
        onComplete?.({ ...runStats, seconds: Math.round(runStats.seconds) });
        card?.show?.(runStats);
      }
      return;
    }
    if (spokenAt < 0) {
      const done = radio.spoken.has('l11_brandt_build') && radio.quiet;
      if (done || lastLines > 45) spokenAt = lastLines;
      return;
    }
    if (lastLines < spokenAt + P.beforeFade) return;
    ending = true;
    sound?.setDrone?.(0);
    sound?.lastNote?.();
    hud?.clearHint?.();
    syncHud(true);
  }
  function startLastLines() {
    lastLines = 0;
    say('l11_ines_days', { delay: 2.5 });
    say('l11_okafor_stop', { delay: 6.5 });
    say('l11_brandt_build', { delay: 10.5 });
  }

  // --- The tick ------------------------------------------------------------------------------------------------------------------------
  const here = { x: 0, hour: 0, busker: PEOPLE.busker, listener: player.pos };
  function ambience(dt) {
    here.x = lx();
    here.hour = level.hour ?? 0;
    here.listener = player.pos;
    sound?.tick?.(dt, here);
    level.setCrowdPlayer?.(player.pos);
    level.trams?.tick?.(dt, scene ? null : player.pos);
  }
  function tickCinematic(dt) {
    if (!active || !(dt > 0)) return;
    ambience(dt);
    tickPeople(dt);
  }
  function tick(dt, cmd = null) {
    if (!active || scene) return;
    lighting?.setZone?.(threedaysZoneFor(player.pos.x, player.pos.z));
    if (player.dead) return;
    if (cmd?.shiftPressed) deadClick();
    clickSeen = false;
    if (!(dt > 0)) return;
    stepTime += dt;
    if (!endShown) runStats.seconds += dt;
    if (dipFade > 0) dipFade = Math.max(0, dipFade - dt / 1.1);
    if (player.pos.y < FALL_LIMIT || !isThreedaysX(player.pos.x)) {
      const sp = safeSpot(player.pos.x);
      player.teleport?.(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, collision());
      cameraRig?.snap?.(player);
      dipFade = 1;
    }
    ambience(dt);
    radio.tick(dt);
    tickQuarrel(dt);
    tickPeople(dt);
    tickPistol(dt);
    if (stepIndex < AT.ending) tickBarks(dt);
    tickLost(dt);

    const x = player.pos.x;
    switch (currentStep().id) {
      case 'park':
        if (gap(player.pos, nell.pos) < 7) say('l11_nell_tea') && say('l11_nell_bucket', { delay: 7 });
        if (x > TRIGGERS.argue) advance();
        break;
      case 'argue':
        if (x > TRIGGERS.meet || quarrel === -2) advance();
        break;
      case 'meet_ines': {
        if (!met && (gap(player.pos, ines.pos) < 7 || x > TRIGGERS.street)) {
          met = true;
          stepTime = 0;
          ines.face(player.pos.x, player.pos.z);
          if (gap(nell.pos, player.pos) > 12) nell.appear(PEOPLE.nellGate, 'stand');
          say('l11_ines_meet', { delay: 0.5 });
          say('l11_ines_readings', { delay: 5 });
          say('l11_nell_send', { delay: 11 });
          sato.go([{ x: X(70), z: -2.2 }, { x: X(84), z: -0.6 }]);
        }
        if (!met) break;
        if (!ines.walking && stepTime > 13) ines.go(from(INES_PATH, ines.pos.x));
        if (x > TRIGGERS.street) {
          if (!ines.walking) ines.go(from(INES_PATH, ines.pos.x));
          advance();
        }
        break;
      }
      case 'street':
        if (!sato.walking) sato.go(from(INES_PATH, sato.pos.x));
        if (x > X(140)) radio.spoken.has('l11_ines_eleven') || say('l11_ines_eleven');
        if (x > TRIGGERS.bridge) advance();
        break;
      case 'bridge':
        if (!sato.walking && sato.pos.x < X(340)) sato.go(from(INES_PATH, sato.pos.x));
        if (x > TRIGGERS.scene && x < SPAWNS.far.x - 20) playBridge();
        if (!scene && x > TRIGGERS.office) {
          crossed = true;
          advance();
        }
        break;
      case 'office':
        tickOffice(dt);
        break;
      case 'barrier': {
        capSpeed(inOffice(x, player.pos.z));
        const together = gap(player.pos, ines.pos) < 6 && ines.pos.x > BEACON_AT.x - 6;
        if (!flares.given && giftIn < 0 && (together || (x > BEACON_AT.x + 8 && stepTime > 6) || stepTime > P.riverwatch)) {
          ines.face(player.pos.x, player.pos.z);
          say('l11_ines_beacon');
          giftIn = P.gift;
        }
        if (giftIn > 0 && (giftIn -= dt) <= 0) {
          give();
          ines.go(RAIL_PATH.slice(1));
        }
        if (flares.given && (x > TRIGGERS.ending || stepTime > P.riverwatch + P.giftWait)) advance();
        break;
      }
      case 'ending':
        if (lastLines < 0) startLastLines();
        tickEnding(dt);
        break;
      default:
    }
    syncHud();
  }

  // --- Checkpoints ------------------------------------------------------------------------------------------------------------------------
  function checkpoint() {
    const s = currentStep();
    lastCheckpoint = { version: 1, missionId: MISSION_ID, sectionId: s.sectionId, stepId: s.id, stepIndex, checkpointNumber: stepIndex, timeline: THEN, spawn: { ...STEP_START[s.id] }, savedAt: Date.now() };
    try {
      window.localStorage.setItem(THREEDAYS_CHECKPOINT_KEY, JSON.stringify(lastCheckpoint));
    } catch {
      // Storage can be blocked; the checkpoint still works for this page.
    }
    return { ...lastCheckpoint };
  }
  function readCheckpoint() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(THREEDAYS_CHECKPOINT_KEY) || 'null');
      if (!raw || AT[raw.stepId] === undefined) return null;
      return { ...raw, stepIndex: AT[raw.stepId], timeline: THEN, spawn: { ...STEP_START[raw.stepId] } };
    } catch {
      return null;
    }
  }
  function clearCheckpoint() {
    lastCheckpoint = null;
    try {
      window.localStorage.removeItem(THREEDAYS_CHECKPOINT_KEY);
    } catch {
      // Ignore storage errors.
    }
    return true;
  }

  // --- Lifecycle --------------------------------------------------------------------------------------------------------------------------
  function wake() {
    active = true;
    card?.restore?.();
    enemies?.deactivateGroup?.('merrow');
    pickups?.clearAmmoDrops?.();
    if (getTimeline && getTimeline() !== THEN) applyTimeline?.(THEN, { renderNow: false });
    shiftModes?.setMode?.('dead');
    // Until the shift modes answer a press themselves, the gate keeps the other side shut. There is none.
    if (!shift?.setDriver) shift?.setGate?.(() => ({ locked: true, message: 'The cuff is dead.', messageDuration: 0.01 }));
    audio?.preloadVoices?.([...THREEDAYS_VOICE_IDS, ...L11_ARGUE.subtitles.map((l) => l.voice)]);
  }
  function start({ fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
    dropScene();
    if (fresh) cutscenes?.reset?.();
    wake();
    radio.reset();
    heard.clear();
    nudges = 0;
    capped = null;
    Object.assign(runStats, { seconds: 0, kills: 0, shifts: 0, deaths: 0, clicks: 0 });
    if (fresh) clearCheckpoint();
    const saved = useSavedCheckpoint && !fresh ? readCheckpoint() : null;
    lastCheckpoint = saved;
    enterStep(saved ? saved.stepIndex : 0, { load: true, fromCheckpoint: Boolean(saved) });
    if (stepIndex === 0) playIntro();
    if (renderNow) post?.render?.(1 / 60);
    return getState();
  }
  function stop({ restoreSandbox = true } = {}) {
    dropScene();
    takeAway();
    active = false;
    ending = false;
    endFade = dipFade = 0;
    capped = null;
    radio.clear();
    sound?.quiet?.();
    for (const who of Object.values(people)) who.leave();
    player.setSpeedCap?.(null);
    if (!shift?.setDriver) shift?.setGate?.(null);
    shiftModes?.setMode?.('tap');
    card?.restore?.();
    if (restoreSandbox) enemies?.activateGroup?.('merrow', { alertPlayer: false, resetBeforeActivate: true });
    syncHud(true);
    hud?.sync?.();
    return getState();
  }
  function skipTo(target, { renderNow = true } = {}) {
    const key = String(target ?? '').trim().toLowerCase();
    const index = Number.isFinite(target) ? clamp(Math.floor(target), 0, LAST) : AT[ALIASES[key] ?? key];
    if (index === undefined) return { ok: false, reason: `Unknown mission step: ${target}`, state: getState() };
    dropScene();
    wake();
    radio.reset();
    enterStep(index, { load: true });
    if (renderNow) post?.render?.(1 / 60);
    return { ok: true, state: getState() };
  }
  /** Debug: finishes the current step as if it had been played. The last one is the ending. */
  function completeStep({ renderNow = true } = {}) {
    if (!active) return { ok: false, reason: 'Mission is not active', state: getState() };
    if (!is('ending')) enterStep(stepIndex + 1, { load: true });
    else if (!ending) {
      if (lastLines < 0) lastLines = 0;
      radio.clear();
      spokenAt = lastLines - P.beforeFade;
    }
    if (renderNow) post?.render?.(1 / 60);
    return { ok: true, state: getState() };
  }
  function handleRespawn() {
    if (!active) return false;
    runStats.deaths += 1;
    const cp = lastCheckpoint ?? readCheckpoint() ?? checkpoint();
    time?.reset?.();
    audio?.setTimeScale?.(1);
    player.resetHealth?.();
    post?.setDeathFade?.(0);
    weapon?.reset?.();
    shiftModes?.setMode?.('dead');
    capped = null;
    events?.emit?.('playerRespawned', { health: player.health, maxHealth: player.maxHealth, spawn: { ...cp.spawn }, timeline: THEN, checkpoint: { ...cp } });
    enterStep(cp.stepIndex, { fromCheckpoint: true });
    return true;
  }

  unsubs.push(shiftModes?.on?.('deadClick', () => (clickSeen = true)), events?.on?.('beaconFired', onFired));
  level.trams?.onBell?.((car) => active && sound?.bell?.({ x: car.x, y: 2, z: car.z }));

  function getState() {
    const s = currentStep();
    return {
      active, missionId: MISSION_ID, sectionId: s.sectionId, sectionTitle: s.sectionTitle, stepId: s.id, stepIndex, stepLabel: s.label,
      objective: getObjectiveLine(), waypoint: getWaypoint(), music: 'off', escapementUnlocked: false, stepTime: r2(stepTime),
      scene, dated, found, looked: r2(looked), officeTime: r2(officeTime), quarrel: r2(quarrel), met, crossed, lostFor: r2(lostFor),
      people: Object.fromEntries(Object.entries(people).map(([id, p]) => [id, { x: r2(p.pos.x), z: r2(p.pos.z), present: p.present, walking: p.walking }])),
      beacon: { ...flares, lower: r2(flares.lower) },
      hour: r2(level.hour ?? 0),
      heard: [...heard].filter((h) => typeof h === 'string'),
      spokenLines: [...radio.spoken],
      runStats: { ...runStats, seconds: Math.round(runStats.seconds) },
      ending, endShown, endFade: r2(endFade), lastLines: r2(lastLines),
      checkpointKey: THREEDAYS_CHECKPOINT_KEY, checkpoint: lastCheckpoint ? { ...lastCheckpoint } : null,
      steps: THREEDAYS_STEPS.map((q) => q.id), spawns: SPAWNS,
    };
  }

  return {
    get isActive() {
      return active;
    },
    get state() {
      return getState();
    },
    driving: false,
    handsDown: false,
    walkScale: 1,
    get wakeFade() {
      return active ? Math.max(dipFade, endFade) : 0;
    },
    get runStats() {
      return { ...runStats, seconds: Math.round(runStats.seconds), ending, endShown };
    },
    people,
    start, stop, skipTo, completeStep, resetSection: handleRespawn, handleRespawn, checkpoint, clearCheckpoint, readCheckpoint, getState, getObjectiveLine,
    getMusic: () => 'off',
    tick,
    tickDriving() {},
    applyCamera() {},
    tickCinematic,
    dispose() {
      dropScene();
      takeAway();
      for (const who of Object.values(people)) who.leave();
      for (const off of unsubs) off?.();
      if (!shift?.setDriver) shift?.setGate?.(null);
      card?.restore?.();
    },
  };
}
