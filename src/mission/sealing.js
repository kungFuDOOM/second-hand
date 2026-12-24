import { getControlPrompts } from '../core/input.js';
import {
  S1_ARMOR_SPECS,
  S1_BOUNDS,
  S1_CONTACT_ENEMY_SPECS,
  S1_PUSH_ENEMY_SPECS,
  S1_SPAWNS,
  S1_TARGET_SPECS,
  S1_TRIGGERS,
} from '../world/sealing/rationCorridor.js';
import {
  S2_BOUNDS,
  S2_SPAWNS,
  S2_TRIGGERS,
} from '../world/sealing/thenArcade.js';
import {
  S3_ARMOR_SPECS,
  S3_SPAWNS,
  S3_TRIGGERS,
  S3_WAVE1_ENEMY_SPECS,
  S3_WAVE2_ENEMY_SPECS,
} from '../world/sealing/thenMarket.js';
import {
  FINALE,
  S4_ARMOR_SPECS,
  S4_BREAKWATER_SPECS,
  S4_STACK_DECK_SPECS,
  S4_STACK_RETREAT,
  S4_STACK_WAVE1_SPECS,
  S4_STACK_WAVE2_SPECS,
  S4_INTAKE_NOW_SPECS,
  S4_INTAKE_REINF_SPECS,
  S4_INTAKE_THEN_SPECS,
  S4_BOUNDS,
  S4_SPAWNS,
  S4_TRIGGERS,
  harbourZoneFor,
} from '../world/sealing/harbourWorks.js';

export const CHECKPOINT_STORAGE_KEY = 'sh-sealing-checkpoint';
export const SHIFT_LOCKED_MESSAGE = 'The Escapement is locked. Fight through to the bulkhead.';
export const SHIFT_CYCLING_MESSAGE = 'The Escapement is cycling. Hold at the bulkhead.';
export const FIRST_SHIFT_OBJECTIVE = 'Shift. The wall is a door in 2411.';

// Cold open pacing.
const OPEN_MAG = 30;
const OPEN_RESERVE = 240;
const LOW_MAG = 5;
const WAKE_FADE_SECONDS = 1.1;
const FALL_OUT_Y = -7.0; // below every floor (the trench water sits at -3.2)
const WAKE_MAX_SECONDS = 20; // a player who stays in the pod room still gets attacked
const POD_EXIT_X = -65.6; // past the pod room doorway
const WAKE_END_X = -61.5; // inside the atrium, so the first contact starts there
const HINT_MOVED_METERS = 1.2;
const COVER_HINT_SECONDS = 4.0; // a suggestion, so it gives up instead of nagging
// Pinned at the bulkhead before the Escapement comes back, shorter once the push is beaten.
const CORNER_HOLD_SECONDS = 3.5;
const CORNER_CLEAR_SECONDS = 2.0;

export const SEALING_STEPS = Object.freeze([
  Object.freeze({
    id: 'wake',
    label: 'wake in the pod room',
    sectionId: 's1-ration-corridor',
    sectionTitle: 'Ration Corridor',
  }),
  Object.freeze({
    id: 'ration_contact',
    label: 'break the first ASF contact',
    sectionId: 's1-ration-corridor',
    sectionTitle: 'Ration Corridor',
  }),
  Object.freeze({
    id: 'push_through',
    label: 'push through to the bulkhead',
    sectionId: 's1-ration-corridor',
    sectionTitle: 'Ration Corridor',
  }),
  Object.freeze({
    id: 'bulkhead_corner',
    label: 'hold at the sealed bulkhead',
    sectionId: 's1-ration-corridor',
    sectionTitle: 'Ration Corridor',
  }),
  Object.freeze({
    id: 'first_shift',
    label: 'shift through bulkhead',
    sectionId: 's2-first-shift',
    sectionTitle: 'First Shift',
  }),
  Object.freeze({
    id: 'cross_arcade',
    label: 'cross stone arcade',
    sectionId: 's2-first-shift',
    sectionTitle: 'First Shift',
  }),
  Object.freeze({
    id: 'arcade_exited',
    label: 'arcade exited',
    sectionId: 's2-first-shift',
    sectionTitle: 'First Shift',
  }),
  Object.freeze({
    id: 'market_wave1',
    label: 'clear the market patrol',
    sectionId: 's3-market-fight',
    sectionTitle: 'Market Fight',
  }),
  Object.freeze({
    id: 'market_wave2',
    label: 'repel the flanking reinforcements',
    sectionId: 's3-market-fight',
    sectionTitle: 'Market Fight',
  }),
  Object.freeze({
    id: 'market_clear',
    label: 'shift through the east gate',
    sectionId: 's3-market-fight',
    sectionTitle: 'Market Fight',
  }),
  Object.freeze({
    id: 'scrubber_entrance',
    label: 'scrubber halls entrance reached',
    sectionId: 's3-market-fight',
    sectionTitle: 'Market Fight',
  }),
  Object.freeze({
    id: 'pump_gallery',
    label: 'pump gallery reached',
    sectionId: 's4-harbour-works',
    sectionTitle: 'Harbour Works',
  }),
  Object.freeze({
    id: 'intake_cross',
    label: 'cross the intake trench',
    sectionId: 's4-harbour-works',
    sectionTitle: 'Harbour Works',
  }),
  Object.freeze({
    id: 'breakwater',
    label: 'follow the breakwater',
    sectionId: 's4-harbour-works',
    sectionTitle: 'Harbour Works',
  }),
  Object.freeze({
    id: 'lamp_stack',
    label: 'reach the lamp stack',
    sectionId: 's4-harbour-works',
    sectionTitle: 'Harbour Works',
  }),
  Object.freeze({
    id: 'last_stand',
    label: 'hold the Lamp Stack',
    sectionId: 's4-harbour-works',
    sectionTitle: 'Harbour Works',
  }),
  Object.freeze({
    id: 'charge',
    label: 'send the charge back',
    sectionId: 's4-harbour-works',
    sectionTitle: 'Harbour Works',
  }),
  Object.freeze({
    id: 'crew_door',
    label: 'crew door reached',
    sectionId: 's4-harbour-works',
    sectionTitle: 'Harbour Works',
  }),
]);

// HUD callouts per step: the big centre banner (title, subtitle) and a radio line (speaker, text, voice id).
const STEP_CALLOUTS = Object.freeze({
  wake: { banner: ['STASIS BAY', 'MERROW ARC 2650, ASF RAID'], radio: ['CONTROL', 'ASF are storming Line 17. Out of the pod room and move.', 'radio_wake'] },
  ration_contact: { radio: ['ASF', 'Armed contact in the queue. Put them down.', 'radio_ration'] },
  push_through: { radio: ['CONTROL', 'Line broken. Reload and push for the bulkhead.', 'radio_push'] },
  bulkhead_corner: { banner: ['CORNERED', 'ASF AT THE SIDE DOOR'], radio: ['CONTROL', 'Breach at the side door. Hold while the Escapement cycles.', 'radio_corner'] },
  first_shift: { banner: ['FIRST SHIFT', 'THE WALL IS A DOOR IN 2411'], radio: ['CONTROL', 'The Escapement is unlocked. Shift now and get out of there.', 'radio_shift'] },
  cross_arcade: { radio: ['CONTROL', 'Follow the gold chevrons through the arcade.', 'radio_arcade'] },
  arcade_exited: { banner: ['SECTION 2 COMPLETE', 'MARKET STREET'], radio: ['CONTROL', 'Market ahead. Expect ASF.', 'radio_market'] },
  market_wave1: { banner: ['WAVE 1', 'ASF PATROL'], radio: ['ASF', 'Contact. Hold the chokepoint.', 'radio_wave1'] },
  market_wave2: { banner: ['WAVE 2', 'REINFORCEMENTS'], radio: ['ASF', 'Flank them. Walkway and alley.', 'radio_wave2'] },
  market_clear: { banner: ['MARKET CLEAR', 'SHIFT TO NOW'], radio: ['CONTROL', 'The east gate is open in NOW.', 'radio_gate'] },
  scrubber_entrance: {
    banner: ['SECTION 3 COMPLETE', 'HARBOUR WORKS'],
    radio: ['CONTROL', 'The halls are locked down from inside. Go round under the old harbour. My crew door is at the foot of the Lamp Stack.'],
  },
  pump_gallery: {
    banner: ['PUMP GALLERY', 'CREW CACHE'],
    radio: ['CONTROL', 'That door will not open again. Take what you need from the cache. The shutter is jammed, but the old quay runs straight through it.'],
  },
  intake_cross: { radio: ['CONTROL', 'Intake hall. The trench has no bridge in your time. In 2411 the fish pier crossed right there.'] },
  breakwater: {
    banner: ['THE BREAKWATER', 'LAMP STACK AHEAD'],
    radio: ['CONTROL', 'See the lighthouse? In my time it is the Lamp Stack. Culvert 9 runs under the old breakwater. Use both.'],
  },
  lamp_stack: { banner: ['THE LAMP STACK', 'MERROW LIGHT, SEALED 2411'], radio: ['CONTROL', 'You are inside the stack. My door is on the south wall. Move.'] },
  last_stand: {
    banner: ['LAST STAND', 'HOLD THE LAMP STACK'],
    radio: ['CONTROL', 'The door is seized in its frame. I am cutting it from my side. Give me a minute, and keep them off me.'],
  },
  charge: {
    banner: ['THE CHARGE', 'SEND IT BACK'],
    radio: [
      'CONTROL',
      'They set a breaching charge on the lamp deck. When it goes, the stack comes down on both of us. My stair is gone. Yours is not: climb the old lighthouse in 2411, shift onto the deck, and push it back out of their hole.',
    ],
  },
  crew_door: { banner: ['SECTION 4 COMPLETE', 'SCRUBBER HALLS'] },
});

// Where the radar ping and compass marker point for each step (x, z). Steps without one show none.
const bulkheadWaypoint = () => [S2_SPAWNS.bulkheadStart.x, S2_SPAWNS.bulkheadStart.z];
const STEP_WAYPOINTS = Object.freeze({
  wake: bulkheadWaypoint,
  ration_contact: bulkheadWaypoint,
  push_through: bulkheadWaypoint,
  bulkhead_corner: bulkheadWaypoint,
  cross_arcade: () => [S2_TRIGGERS.arcadeExitX, 0],
  arcade_exited: () => [S3_TRIGGERS.marketEngageX, 0],
  market_clear: () => [S3_TRIGGERS.scrubberEnterX, 0],
  scrubber_entrance: () => [S4_TRIGGERS.galleryEnterX + 2, 0.4],
  pump_gallery: () => [40.0, 0.4],
  intake_cross: () => [53.0, 0.0],
  breakwater: () => [S4_TRIGGERS.stackEnterX, -12.0],
  lamp_stack: () => [(S4_TRIGGERS.crewDoor.minX + S4_TRIGGERS.crewDoor.maxX) / 2, -2.4],
  crew_door: () => [S4_TRIGGERS.hatch.x, S4_TRIGGERS.hatch.z],
  charge: () => [FINALE.charge.x, FINALE.charge.z],
});

// Retained alias for S1 consumers.
export const SEALING_S1_STEPS = SEALING_STEPS;

const S1_TARGET_GROUP = 'sealing-s1';
const S1_CONTACT_GROUP = 'sealing-s1-contact';
const S1_PUSH_GROUP = 'sealing-s1-push';
const S3_WAVE1_GROUP = 'sealing-s3-wave1';
const S3_WAVE2_GROUP = 'sealing-s3-wave2';
const S1_ARMOR_GROUP = 'sealing-s1-armor';
const S3_ARMOR_GROUP = 'sealing-s3-armor';
const S4_INTAKE_THEN_GROUP = 'sealing-s4-intake-then';
const S4_INTAKE_NOW_GROUP = 'sealing-s4-intake-now';
const S4_REINF_GROUP = 'sealing-s4-intake-reinf';
const S4_BREAKWATER_GROUP = 'sealing-s4-breakwater';
const S4_ARMOR_GROUP = 'sealing-s4-armor';
const S4_STACK_W1_GROUP = 'sealing-s4-stack-w1';
const S4_STACK_DECK_GROUP = 'sealing-s4-stack-deck';
const S4_STACK_W2_GROUP = 'sealing-s4-stack-w2';
const S4_STACK_GROUPS = [S4_STACK_W1_GROUP, S4_STACK_DECK_GROUP, S4_STACK_W2_GROUP];
const S4_GROUPS = [S4_INTAKE_THEN_GROUP, S4_INTAKE_NOW_GROUP, S4_REINF_GROUP, S4_BREAKWATER_GROUP, ...S4_STACK_GROUPS];
// The last stand: the cutter blows the wall once the first wave thins (or at the latest), a second
// wave follows, and the ASF pull out when Wren's door is nearly through (or everyone is down).
const LAST_STAND_SECONDS = 75;
const BREACH_EARLIEST = 18;
const BREACH_LATEST = 30;
const WAVE2_AFTER_BREACH = 9;
const REVEAL_HOLD = 7.5;
// The charge: time on the fuse from the moment Wren spots it, then the payoff before the door opens.
const CHARGE_SECONDS = 45;
const PAYOFF_HOLD = 6.5;
// The hall calls in its reserve once this few are left standing (or after this long).
const REINF_AT_ALIVE = 2;
const REINF_AFTER_SECONDS = 75;
const stepIndexOf = (id) => SEALING_STEPS.findIndex((st) => st.id === id);
const WAVE1_STEP_INDEX = stepIndexOf('market_wave1');
const FIRST_SHIFT_STEP_INDEX = stepIndexOf('first_shift');
const CORNER_STEP_INDEX = stepIndexOf('bulkhead_corner');
const ARCADE_EXITED_STEP_INDEX = stepIndexOf('arcade_exited');
const PUMP_GALLERY_STEP_INDEX = stepIndexOf('pump_gallery');
const INTAKE_STEP_INDEX = stepIndexOf('intake_cross');
const BREAKWATER_STEP_INDEX = stepIndexOf('breakwater');
const LAMP_STACK_STEP_INDEX = stepIndexOf('lamp_stack');
// Default era for a checkpoint at each harbour step (where its spawn is open ground).
const LAST_STAND_STEP_INDEX = stepIndexOf('last_stand');
const CHARGE_STEP_INDEX = stepIndexOf('charge');
const CREW_DOOR_STEP_INDEX = stepIndexOf('crew_door');
const HARBOUR_STEP_TIMELINE = Object.freeze({
  pump_gallery: 1,
  intake_cross: 0,
  breakwater: 0,
  lamp_stack: 1,
  last_stand: 1,
  charge: 1,
  crew_door: 1,
});
const HARBOUR_STEP_CHECKPOINT = Object.freeze({
  pump_gallery: 4,
  intake_cross: 4,
  breakwater: 5,
  lamp_stack: 6,
  last_stand: 6,
  charge: 7,
  crew_door: 7,
});

function cloneSpawn(sp) {
  return {
    x: Number(sp.x) || 0,
    y: Number(sp.y) || 0,
    z: Number(sp.z) || 0,
    yaw: Number(sp.yaw) || 0,
    pitch: Number(sp.pitch) || 0,
  };
}

/**
 * Mission controller for Map 1: "The Sealing".
 * Implements the section/step state machine across:
 * - Section 1: NOW 2650 Ration Corridor cold open: wake mid raid, fight two ASF groups, get cornered
 *   at the sealed bulkhead (checkpoint 1). Controls are taught by one line prompts as they matter.
 * - Section 2: First Shift through the THEN 2411 sunlit stone arcade onto Merrow market street (checkpoint 2)
 * - Section 3: THEN market fight in two ASF patrol waves, then the NOW-only east gate (checkpoint 3)
 *
 * Exposes checkpoints in sessionStorage under "sh-sealing-checkpoint",
 * HUD objective line updates, shift locking until the player is cornered at the bulkhead,
 * checkpoint respawn on death, and the window.__sh.mission debug surface.
 */
export function createSealingMission({
  cutscenes = null,
  level,
  player,
  cameraRig,
  weapon,
  targets,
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
  const s1Section = level?.extensions?.['sealing-s1'] || null;
  const podSection = level?.extensions?.['sealing-pod'] || null;
  const s2Section = level?.extensions?.['sealing-s2'] || null;
  const s3Section = level?.extensions?.['sealing-s3'] || null;
  const s4Section = level?.extensions?.['sealing-s4'] || null;

  // Register every S1 group up front (dormant until the mission is active so sandbox tests see the
  // original 6 Merrow enemies and 0 new shaders compile at runtime). The S1 range plates stay
  // registered for sandbox and test use; the mission itself never switches them on.
  if (targets) {
    targets.addGroup(S1_TARGET_GROUP, S1_TARGET_SPECS, { active: false, stayDown: true });
  }
  if (enemies) {
    enemies.spawnGroup(S1_CONTACT_GROUP, S1_CONTACT_ENEMY_SPECS, { active: false });
    enemies.spawnGroup(S1_PUSH_GROUP, S1_PUSH_ENEMY_SPECS, { active: false });
    enemies.spawnGroup(S3_WAVE1_GROUP, S3_WAVE1_ENEMY_SPECS, { active: false });
    enemies.spawnGroup(S3_WAVE2_GROUP, S3_WAVE2_ENEMY_SPECS, { active: false });
    enemies.spawnGroup(S4_INTAKE_THEN_GROUP, S4_INTAKE_THEN_SPECS, { active: false });
    enemies.spawnGroup(S4_INTAKE_NOW_GROUP, S4_INTAKE_NOW_SPECS, { active: false });
    enemies.spawnGroup(S4_REINF_GROUP, S4_INTAKE_REINF_SPECS, { active: false });
    enemies.spawnGroup(S4_BREAKWATER_GROUP, S4_BREAKWATER_SPECS, { active: false });
    enemies.spawnGroup(S4_STACK_W1_GROUP, S4_STACK_WAVE1_SPECS, { active: false });
    enemies.spawnGroup(S4_STACK_DECK_GROUP, S4_STACK_DECK_SPECS, { active: false });
    enemies.spawnGroup(S4_STACK_W2_GROUP, S4_STACK_WAVE2_SPECS, { active: false });
  }

  pickups?.addGroup(S1_ARMOR_GROUP, S1_ARMOR_SPECS, { active: false });
  pickups?.addGroup(S3_ARMOR_GROUP, S3_ARMOR_SPECS, { active: false });
  pickups?.addGroup(S4_ARMOR_GROUP, S4_ARMOR_SPECS, { active: false });

  let active = false;
  let stepIndex = 0;
  let escapementUnlocked = false;
  let firstShiftDone = false;
  let sectionComplete = false;
  const cachesUsed = { gallery: false, harbour: false, stack: false };
  const S4_CACHES = [S4_TRIGGERS.cache, S4_TRIGGERS.harbourCache, S4_TRIGGERS.stackCache];
  let intakeStarted = false;
  let reinfReleased = false;
  let hallCallDone = false;
  let intakeSeconds = 0;
  // Finale state.
  let standTime = 0;
  let breachAt = -1;
  let wave2Released = false;
  let revealAt = -1;
  let revealLineAt = -1;
  let chargeLeft = CHARGE_SECONDS;
  let chargeBeepAt = 0;
  let payoffAt = -1;
  let payoffBlown = false;
  let payoffInScene = false;
  let outroPlaying = false;
  let blastLight = 0;
  const blastLightPos = { x: 0, y: 0, z: 0 };
  let lastCheckpoint = null;
  let lastDevice = input ? input.activeDevice : 'kbm';

  // Cold open state. Time runs on the world clock, so it holds behind the title and pause overlay.
  let stepTime = 0;
  let wakeStarted = false;
  let standWave2Released = false;
  let wakeFade = 0;
  // The end: walking up to the crew passage hatch fades out and hands the run's stats to onComplete.
  const END_FADE_SECONDS = 1.6;
  let endFade = 0;
  let ending = false;
  let endShown = false;
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0 };
  let introPending = false; // the intro cutscene is playing; beginWake runs when it ends
  let openSeconds = 0; // from the first live wake frame to the first shift
  let shotsAtWake = 0;
  let shownHint = '';
  let coverHintTime = 0;
  const hintsDone = new Set();
  const wakePose = { x: 0, z: 0 };

  function getStepDef(idx = stepIndex) {
    return SEALING_STEPS[Math.max(0, Math.min(SEALING_STEPS.length - 1, idx))];
  }

  function resolveStepIndex(stepOrIndex) {
    if (typeof stepOrIndex === 'number' && Number.isFinite(stepOrIndex)) {
      return Math.max(0, Math.min(SEALING_STEPS.length - 1, Math.floor(stepOrIndex)));
    }
    if (typeof stepOrIndex === 'string') {
      const normalized = stepOrIndex.trim().toLowerCase();
      const byId = SEALING_STEPS.findIndex((s) => s.id === normalized || s.label === normalized);
      if (byId !== -1) return byId;
      if (normalized === 's1' || normalized === 's1-ration-corridor' || normalized === 'ration') {
        return 0;
      }
      if (
        normalized === 'bulkhead_reached' ||
        normalized === 's2' ||
        normalized === 's2-first-shift' ||
        normalized === 'arcade'
      ) {
        return FIRST_SHIFT_STEP_INDEX;
      }
      if (normalized === 'checkpoint2' || normalized === 'market') {
        return stepIndexOf('arcade_exited');
      }
      if (normalized === 's3' || normalized === 's3-market-fight') {
        return WAVE1_STEP_INDEX;
      }
      if (normalized === 'checkpoint3' || normalized === 'scrubber') {
        return stepIndexOf('scrubber_entrance');
      }
      if (normalized === 's4' || normalized === 's4-harbour-works' || normalized === 'checkpoint4' || normalized === 'harbour') {
        return PUMP_GALLERY_STEP_INDEX;
      }
      if (normalized === 'checkpoint5') return stepIndexOf('breakwater');
      if (normalized === 'checkpoint6') return stepIndexOf('lamp_stack');
      if (normalized === 'checkpoint7') return CHARGE_STEP_INDEX;
    }
    return -1;
  }

  function getSpawnForStep(stepId) {
    if (stepId === 'push_through') return S1_SPAWNS.push;
    if (stepId === 'bulkhead_corner') return S1_SPAWNS.bulkhead;
    if (stepId === 'first_shift') return S2_SPAWNS.bulkheadStart;
    if (stepId === 'cross_arcade') return S2_SPAWNS.bulkheadStart;
    if (stepId === 'arcade_exited') return S2_SPAWNS.marketExit;
    if (stepId === 'market_wave1' || stepId === 'market_wave2') return S3_SPAWNS.wave1Start;
    if (stepId === 'market_clear') return S3_SPAWNS.gateApproach;
    if (stepId === 'scrubber_entrance') return S3_SPAWNS.scrubberEntrance;
    if (stepId === 'pump_gallery') return S4_SPAWNS.pumpGallery;
    if (stepId === 'intake_cross') return S4_SPAWNS.intakeWest;
    if (stepId === 'breakwater') return S4_SPAWNS.breakwater;
    if (stepId === 'lamp_stack' || stepId === 'last_stand') return S4_SPAWNS.lampStack;
    if (stepId === 'charge') return S4_SPAWNS.chargeStart;
    if (stepId === 'crew_door') return S4_SPAWNS.crewDoor;
    return S1_SPAWNS.entrance;
  }

  function getDefaultTimelineForStep(stepId) {
    if (stepId in HARBOUR_STEP_TIMELINE) return HARBOUR_STEP_TIMELINE[stepId];
    return stepIndexOf(stepId) <= FIRST_SHIFT_STEP_INDEX || stepId === 'scrubber_entrance' ? 1 : 0;
  }

  // Checkpoint number each step belongs to (0 = none): 1 bulkhead, 2 market, 3 scrubber entrance.
  function getCheckpointNumberForStep(stepId) {
    if (stepId === 'bulkhead_corner' || stepId === 'first_shift') return 1;
    if (stepId === 'scrubber_entrance') return 3;
    if (stepId in HARBOUR_STEP_CHECKPOINT) return HARBOUR_STEP_CHECKPOINT[stepId];
    return stepIndexOf(stepId) >= ARCADE_EXITED_STEP_INDEX ? 2 : 0;
  }

  function countAlive(groupId, timeline = null) {
    if (!enemies) return 0;
    let alive = 0;
    for (const e of enemies.enemies) {
      if (e.groupId !== groupId || !e.active || e.state === 'DEAD') continue;
      if (timeline !== null && e.timeline !== timeline) continue;
      alive += 1;
    }
    return alive;
  }

  function getObjectiveLine() {
    if (!active) return '';
    const step = getStepDef(stepIndex);
    switch (step.id) {
      case 'wake':
        return 'Get up and move down the ration line.';
      case 'ration_contact':
        return `Break the ASF line (${countAlive(S1_CONTACT_GROUP)} left).`;
      case 'push_through':
        return 'Push through to the sealed bulkhead.';
      case 'bulkhead_corner':
        return 'Cornered. Hold at the bulkhead.';
      case 'first_shift':
        return FIRST_SHIFT_OBJECTIVE;
      case 'cross_arcade':
        return 'Pass through the arcade to the market street.';
      case 'arcade_exited':
        return 'Market street reached. Enter the market.';
      case 'market_wave1':
        return `Clear the ASF patrol (${countAlive(S3_WAVE1_GROUP)} left). A NOW passage runs south of the stalls.`;
      case 'market_wave2':
        return `ASF reinforcements on the walkway and alley (${countAlive(S3_WAVE2_GROUP)} left).`;
      case 'market_clear':
        return 'Market clear. Shift to NOW: the east gate is open there.';
      case 'scrubber_entrance':
        return 'The scrubber halls are sealed. Head east into the Harbour Works.';
      case 'pump_gallery':
        return 'The shutter is jammed. Shift: the 2411 quay runs straight through it.';
      case 'intake_cross': {
        const then = countAlive(S4_INTAKE_THEN_GROUP) + countAlive(S4_REINF_GROUP, 0);
        const now = countAlive(S4_INTAKE_NOW_GROUP) + countAlive(S4_REINF_GROUP, 1);
        return then + now > 0
          ? `Cross the intake trench on the 2411 fish pier. ASF: ${then} in 2411, ${now} in 2650.`
          : 'Hall clear. Cross on the 2411 fish pier and make for the breakwater.';
      }
      case 'breakwater':
        return 'Follow the breakwater to the lighthouse. Shift past what blocks you.';
      case 'lamp_stack':
        return "Reach Wren's crew door at the foot of the Lamp Stack (NOW).";
      case 'last_stand': {
        const left = Math.max(0, Math.ceil(LAST_STAND_SECONDS - standTime));
        const asf = countAlive(S4_STACK_W1_GROUP) + countAlive(S4_STACK_DECK_GROUP) + countAlive(S4_STACK_W2_GROUP);
        if (revealAt >= 0) return 'The ASF are pulling out. Why?';
        return `Hold the stack while Wren cuts the door: ${formatClock(left)}. ASF: ${asf}.`;
      }
      case 'charge':
        return `Push the charge off the lamp deck: ${formatClock(Math.ceil(chargeLeft))}. Climb the 2411 lighthouse, then shift.`;
      case 'crew_door':
        return 'Go down the crew passage and through the hatch into the Scrubber Halls.';
      default:
        return '';
    }
  }

  function formatClock(sec) {
    const s = Math.max(0, sec | 0);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function syncHudObjective() {
    if (!hud) return;
    if (!active) {
      hud.setMissionActive(false);
      return;
    }
    hud.setMissionActive(true);
    const step = getStepDef(stepIndex);
    const kicker =
      step.id === 'arcade_exited'
        ? 'SECTION 2 COMPLETE'
        : step.id === 'scrubber_entrance'
          ? 'SECTION 3 COMPLETE'
          : step.id === 'crew_door'
            ? 'SECTION 4 COMPLETE'
            : stepIndex >= PUMP_GALLERY_STEP_INDEX
              ? 'HARBOUR WORKS'
              : stepIndex < FIRST_SHIFT_STEP_INDEX
                ? 'RATION LINE 17'
                : 'THE SEALING';
    hud.setObjective(getObjectiveLine(), { kicker, visible: true });
    // The charge: point at the old lighthouse door until Holt is up at deck height, then at the cart.
    const wp =
      step.id === 'charge' && player && player.pos.y < S4_BOUNDS.deckY - 1.5
        ? [S4_SPAWNS.towerFoot.x - 2.0, S4_SPAWNS.towerFoot.z - 0.8]
        : STEP_WAYPOINTS[step.id]?.();
    if (wp) hud.setWaypoint?.(wp[0], wp[1]);
    else hud.setWaypoint?.(NaN, NaN);
    hud.setProgress?.(stepIndex / (SEALING_STEPS.length - 1), 'THE SEALING');
  }

  function writeCheckpointToStorage(cp) {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(CHECKPOINT_STORAGE_KEY, JSON.stringify(cp));
      }
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }

  function readCheckpointFromStorage() {
    try {
      if (typeof window === 'undefined' || !window.sessionStorage) return null;
      const raw = window.sessionStorage.getItem(CHECKPOINT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const idx = resolveStepIndex(parsed.stepId);
      if (idx === -1) return null;
      const step = SEALING_STEPS[idx];
      return {
        version: 1,
        missionId: 'the-sealing',
        sectionId: parsed.sectionId || step.sectionId,
        stepId: step.id,
        stepIndex: idx,
        checkpointNumber: Number(parsed.checkpointNumber) || getCheckpointNumberForStep(step.id) || 1,
        timeline: parsed.timeline === 0 ? 0 : 1,
        spawn: cloneSpawn(parsed.spawn || getSpawnForStep(step.id)),
        escapementUnlocked: Boolean(parsed.escapementUnlocked || idx >= FIRST_SHIFT_STEP_INDEX),
        savedAt: Number(parsed.savedAt) || Date.now(),
      };
    } catch {
      return null;
    }
  }

  function clearCheckpoint() {
    lastCheckpoint = null;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem(CHECKPOINT_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors.
    }
    return true;
  }

  function checkpoint(customSpawn = null) {
    const step = getStepDef(stepIndex);
    const spawn = customSpawn ? cloneSpawn(customSpawn) : cloneSpawn(getSpawnForStep(step.id));
    const cpTimeline = getDefaultTimelineForStep(step.id);
    const cpNumber = getCheckpointNumberForStep(step.id);
    const cp = {
      version: 1,
      missionId: 'the-sealing',
      sectionId: step.sectionId,
      stepId: step.id,
      stepIndex,
      checkpointNumber: cpNumber,
      timeline: cpTimeline,
      spawn,
      escapementUnlocked,
      savedAt: Date.now(),
    };
    lastCheckpoint = cp;
    writeCheckpointToStorage(cp);
    return { ...cp, spawn: { ...cp.spawn } };
  }

  /** Puts every mission armor pickup back (section start, skip, or checkpoint restore). */
  function resetMissionPickups() {
    pickups?.clearAmmoDrops?.();
    pickups?.setGroupActive('merrow', false);
    pickups?.resetGroup(S1_ARMOR_GROUP, { active: true });
    pickups?.resetGroup(S3_ARMOR_GROUP, { active: true });
    pickups?.resetGroup(S4_ARMOR_GROUP, { active: true });
  }

  /** Banner and radio line of a step. */
  function showCallout(stepId) {
    const callout = STEP_CALLOUTS[stepId];
    if (!callout || !hud) return;
    if (callout.banner) hud.banner?.(callout.banner[0], callout.banner[1]);
    if (callout.radio) {
      const [speaker, text, voice] = callout.radio;
      hud.radio?.(speaker, text);
      if (voice && !cutscenes?.isActive) audio?.playVoice?.(voice);
    }
  }

  /** Door lamp and buzzer for the mezzanine breach; does nothing if already running. */
  function warnBreach() {
    const at = s1Section?.startBreachWarning?.();
    if (at) audio?.playDoorWarning?.(at);
  }

  /**
   * Puts the corridor (side door, ASF groups, opening magazine) in the state a step expects.
   * `rebuild` is true whenever the player did not simply walk into the step. A debug skip to the first
   * shift lands quietly; only a checkpoint restore brings the final push back.
   */
  function applyCorridorState(stepId, { rebuild, fromCheckpoint, immediateDoor }) {
    const idx = stepIndexOf(stepId);
    if (idx < CORNER_STEP_INDEX || rebuild) s1Section?.clearBreachWarning?.();
    if (stepId === 'bulkhead_corner') warnBreach();
    // A second wave that is already through the door must survive the step change into the corner.
    const waveOut = wave2Released && !rebuild;
    if (idx < CORNER_STEP_INDEX) wave2Released = false;
    s1Section?.setSideDoorOpen(idx >= CORNER_STEP_INDEX, {
      immediate: immediateDoor || idx >= FIRST_SHIFT_STEP_INDEX,
    });

    // The pod room door reopens on a wake reset; otherwise it shuts once the player is through.
    if (stepId === 'wake') podSection?.setDoorClosed(false, { immediate: true });

    if (stepId === 'wake') {
      introPending = false;
      wakeStarted = false;
      wakeFade = 0;
      openSeconds = 0;
      coverHintTime = 0;
      hintsDone.clear();
      weapon?.reset({ nextAmmo: OPEN_MAG, nextReserve: OPEN_RESERVE });
      enemies?.activateGroup(S1_CONTACT_GROUP, { alertPlayer: false, resetBeforeActivate: true });
    } else if (stepId === 'ration_contact') {
      enemies?.activateGroup(S1_CONTACT_GROUP, { alertPlayer: true, resetBeforeActivate: rebuild });
    } else if (rebuild || idx >= ARCADE_EXITED_STEP_INDEX) {
      enemies?.deactivateGroup(S1_CONTACT_GROUP);
    }

    if ((stepId === 'bulkhead_corner' && !waveOut) || (stepId === 'first_shift' && fromCheckpoint)) {
      enemies?.activateGroup(S1_PUSH_GROUP, { alertPlayer: true, resetBeforeActivate: true });
    } else if (idx < CORNER_STEP_INDEX || rebuild || idx >= ARCADE_EXITED_STEP_INDEX) {
      enemies?.deactivateGroup(S1_PUSH_GROUP);
    }
  }

  /** Opens the mezzanine door and sends the second wave through, once per push. */
  function releaseWave2() {
    if (wave2Released) return;
    wave2Released = true;
    s1Section?.setSideDoorOpen(true);
    enemies?.activateGroup(S1_PUSH_GROUP, { alertPlayer: true, resetBeforeActivate: true });
  }

  /** Runs the wake-up beat from its first live frame (not while the title overlay is up). */
  function beginWake() {
    wakeStarted = true;
    wakeFade = 1;
    shotsAtWake = weapon ? weapon.getState().shotsFired : 0;
    wakePose.x = player.pos.x;
    wakePose.z = player.pos.z;
    showCallout('wake');
  }

  function movedSinceWake() {
    return Math.hypot(player.pos.x - wakePose.x, player.pos.z - wakePose.z);
  }

  /** The one control prompt that matters right now, or '' for none. */
  function pickHint() {
    if (!active || player.dead || stepIndex > FIRST_SHIFT_STEP_INDEX) return '';
    const step = getStepDef(stepIndex);
    if (step.id === 'first_shift') return 'shift';
    if (step.id === 'wake') return wakeStarted ? 'move' : '';

    const w = weapon ? weapon.getState() : null;
    if (w?.reloading) hintsDone.add('reload');
    if (w && w.shotsFired !== shotsAtWake) hintsDone.add('shoot');
    if (player.crouching || coverHintTime >= COVER_HINT_SECONDS) hintsDone.add('cover');
    if (movedSinceWake() >= HINT_MOVED_METERS) hintsDone.add('move');

    const hostiles = countAlive(S1_CONTACT_GROUP) + countAlive(S1_PUSH_GROUP);
    // The low-magazine hint counts SMG rounds; the pistol's small magazine would trip it at once.
    const canReload = w && w.active !== 'pistol' && !w.reloading && w.reserve > 0;
    if (canReload && w.ammo <= LOW_MAG) return 'reload';
    if (step.id === 'ration_contact' && !hintsDone.has('shoot')) return 'shoot';
    if (hostiles > 0 && !hintsDone.has('cover')) {
      const z = S1_TRIGGERS.coverZone;
      const { x: px, z: pz } = player.pos;
      if (px >= z.minX && px <= z.maxX && pz >= z.minZ && pz <= z.maxZ) return 'cover';
    }
    // The lull after the first contact is the moment to top up.
    if (step.id === 'push_through' && canReload && w.ammo < w.magSize && !hintsDone.has('reload')) return 'reload';
    return hintsDone.has('move') ? '' : 'move';
  }

  function updateHint(dt = 0) {
    if (!hud?.hint) return;
    const id = pickHint();
    if (id === 'cover') coverHintTime += dt;
    const text = id ? getControlPrompts(input ? input.activeDevice : 'kbm').hints[id] : '';
    if (text === shownHint) return;
    shownHint = text;
    if (text) hud.hint(text, Infinity);
    else hud.clearHint();
  }

  function syncLightingZoneForPlayer() {
    if (!lighting || !player) return;
    if (player.pos.x < -65.4) {
      lighting.setZone('pod-bay');
    } else if (player.pos.x < S1_BOUNDS.zoneCutoffX) {
      lighting.setZone('ration-corridor');
    } else if (player.pos.x < S2_BOUNDS.zoneCutoffX) {
      lighting.setZone('then-arcade');
    } else {
      lighting.setZone(harbourZoneFor(player.pos.x) || 'merrow');
    }
  }

  /**
   * Configures the S3 market groups and exit guide for a step. Waves activate only on their
   * own step; any other step (including a respawn at an earlier checkpoint) leaves them dormant
   * and fully healed. `reset` also parks the previous wave on teleports and respawns.
   */
  function applyMarketState(stepId, { reset = false } = {}) {
    if (!enemies) return;
    if (stepId === 'market_wave1') {
      enemies.deactivateGroup(S3_WAVE2_GROUP);
      enemies.activateGroup(S3_WAVE1_GROUP, { alertPlayer: true, resetBeforeActivate: true });
    } else if (stepId === 'market_wave2') {
      if (reset) enemies.deactivateGroup(S3_WAVE1_GROUP);
      enemies.activateGroup(S3_WAVE2_GROUP, { alertPlayer: true, resetBeforeActivate: true });
    } else if (stepIndex < WAVE1_STEP_INDEX || reset) {
      enemies.deactivateGroup(S3_WAVE1_GROUP);
      enemies.deactivateGroup(S3_WAVE2_GROUP);
    }
    s3Section?.setExitGuideVisible?.(stepId === 'market_clear');
  }

  /** Harbour doors for a step: the vestibule door is shut from the pump gallery on, the crew door opens at the end. */
  function applyHarbourState(stepId, { immediate = false, rebuild = false } = {}) {
    const idx = stepIndexOf(stepId);
    s4Section?.setBackDoorShut?.(idx >= PUMP_GALLERY_STEP_INDEX, { immediate });
    s4Section?.setCrewDoorOpen?.(idx >= CREW_DOOR_STEP_INDEX, { immediate });
    if (idx <= PUMP_GALLERY_STEP_INDEX || rebuild) {
      if (idx <= PUMP_GALLERY_STEP_INDEX) cachesUsed.gallery = false;
      if (idx <= INTAKE_STEP_INDEX) cachesUsed.harbour = false;
      if (idx <= LAST_STAND_STEP_INDEX) cachesUsed.stack = false;
    }
    applyHarbourEnemies(stepId, rebuild);
    applyFinale(stepId, rebuild);
  }

  /**
   * The finale's set pieces for a step: the east wall whole until the last stand blows it, the
   * charge on the deck for the charge step, and both gone (cutter sunk) after it.
   */
  function applyFinale(stepId, rebuild) {
    const idx = stepIndexOf(stepId);
    const fin = s4Section?.finale;
    if (idx === LAST_STAND_STEP_INDEX) {
      standTime = 0;
      breachAt = -1;
      standWave2Released = false;
      revealAt = -1;
      revealLineAt = -1;
      fin?.setBreached(false);
      fin?.resetCharge(false);
      enemies?.activateGroup(S4_STACK_W1_GROUP, { alertPlayer: true, resetBeforeActivate: true });
      enemies?.deactivateGroup(S4_STACK_DECK_GROUP);
      enemies?.deactivateGroup(S4_STACK_W2_GROUP);
    } else if (idx === CHARGE_STEP_INDEX) {
      chargeLeft = CHARGE_SECONDS;
      chargeBeepAt = 0;
      payoffAt = -1;
      payoffBlown = false;
      payoffInScene = false;
      if (!fin?.breached) fin?.setBreached(true);
      fin?.resetCharge(true);
      // Walking in, the troopers who are still falling back finish leaving; a reload clears them.
      if (rebuild) for (const g of S4_STACK_GROUPS) enemies?.deactivateGroup(g);
    } else {
      if (idx > CHARGE_STEP_INDEX) {
        fin?.setBreached(true);
        if (fin?.chargePhase !== 'detonated') fin?.setSpent();
      } else {
        fin?.setBreached(false);
        fin?.resetCharge(false);
      }
      if (rebuild || idx < LAST_STAND_STEP_INDEX) for (const g of S4_STACK_GROUPS) enemies?.deactivateGroup(g);
    }
  }

  /** The hatch at the end of the crew passage: fade out, then the end card. */
  function updateEnding(dt) {
    if (!ending) {
      const h = S4_TRIGGERS.hatch;
      const tl = getTimeline ? getTimeline() : 0;
      const { x, z } = player.pos;
      if (tl === 1 && Math.abs(x - h.x) <= h.halfX && z >= h.z - h.reach && player.pos.y < 1.0) {
        ending = true;
        endFade = 0;
        audio?.playDoorWarning?.({ x: h.x, y: 1.3, z: h.z });
        hud?.setObjective?.('', { visible: false });
        hud?.setWaypoint?.(NaN, NaN);
        hud?.clearBanner?.(); // SECTION 4 COMPLETE goes with the fade, before the end card
      }
      return;
    }
    if (endShown) return;
    endFade = Math.min(1, endFade + dt / END_FADE_SECONDS);
    if (endFade >= 1) {
      endShown = true;
      onComplete?.({ ...runStats, seconds: Math.round(runStats.seconds) });
    }
  }

  /** Big blast feedback: sound, shake by distance, and the borrowed light slot flaring. */
  function blastFeedback(pos, { size = 1, shake = 1 } = {}) {
    audio?.playExplosion?.(pos, { size });
    const d = player ? Math.hypot(player.pos.x - pos.x, player.pos.y - pos.y, player.pos.z - pos.z) : 30;
    const near = Math.min(1, shake * (1.1 - Math.min(1, d / 40)));
    cameraRig?.addShakeTrauma?.(near);
    cameraRig?.addShove?.(pos, player, near);
    blastLight = 1;
    blastLightPos.x = pos.x;
    blastLightPos.y = pos.y;
    blastLightPos.z = pos.z;
  }

  function updateBlastLight(dt) {
    if (blastLight <= 0) return;
    blastLight = Math.max(0, blastLight - dt * 0.9);
    lighting?.setBlastLight?.(blastLightPos, blastLight * blastLight);
  }

  /** The last stand: hold, the wall goes, the deck fills, then the ASF suddenly pull out. */
  function updateLastStand(dt) {
    const fin = s4Section?.finale;
    const before = Math.ceil(LAST_STAND_SECONDS - standTime);
    standTime += dt;
    if (breachAt < 0 && standTime >= BREACH_EARLIEST && (countAlive(S4_STACK_W1_GROUP) <= 1 || standTime >= BREACH_LATEST)) {
      breachAt = standTime;
      fin?.setBreached(true, { blast: true });
      audio?.playSting?.('cutterBlast', { volume: 0.55 });
      fin?.resetCharge(true);
      if (fin) blastFeedback(fin.breachCenter, { size: 1, shake: 0.9 });
      enemies?.activateGroup(S4_STACK_DECK_GROUP, { alertPlayer: true, resetBeforeActivate: true });
      hud?.banner?.('BREACH', 'BOARDERS ON THE LAMP DECK');
      hud?.radio?.('CONTROL', 'They blew the east wall! A cutter is tied up under it, and they are on the deck over your head.');
    }
    if (breachAt >= 0 && !standWave2Released && standTime >= breachAt + WAVE2_AFTER_BREACH) {
      standWave2Released = true;
      enemies?.activateGroup(S4_STACK_W2_GROUP, { alertPlayer: true, resetBeforeActivate: true });
      hud?.radio?.('ASF', 'Culvert team, in. Keep him off that door.');
    }
    const alive = countAlive(S4_STACK_W1_GROUP) + countAlive(S4_STACK_DECK_GROUP) + countAlive(S4_STACK_W2_GROUP);
    if (revealAt < 0 && breachAt >= 0 && (standTime >= LAST_STAND_SECONDS || (standWave2Released && alive === 0 && standTime >= breachAt + 14))) {
      revealAt = standTime;
      // Every trooper still standing breaks off at once: the floor into the culvert, the deck out of the hole.
      enemies?.retreatGroup?.(S4_STACK_W1_GROUP, S4_STACK_RETREAT.floor);
      enemies?.retreatGroup?.(S4_STACK_W2_GROUP, S4_STACK_RETREAT.floor);
      enemies?.retreatGroup?.(S4_STACK_DECK_GROUP, S4_STACK_RETREAT.deck);
      hud?.radio?.('ASF', 'Charge is armed. All teams off the stack, now.');
      revealLineAt = standTime + 2.2;
      syncHudObjective();
    }
    if (revealLineAt >= 0 && standTime >= revealLineAt) {
      revealLineAt = -1;
      hud?.radio?.('CONTROL', 'The ASF are pulling out. They never pull out.');
      audio?.playVoice?.('outro_wren_02');
    }
    if (revealAt >= 0 && standTime >= revealAt + REVEAL_HOLD) {
      advanceStep();
      return;
    }
    if (Math.ceil(LAST_STAND_SECONDS - standTime) !== before) syncHudObjective();
  }

  /** The charge: fuse running, Holt climbs, shifts and shoves it out; then the cutter goes. */
  function updateChargeStep(dt) {
    const fin = s4Section?.finale;
    if (!fin) return;
    const tl = getTimeline ? getTimeline() : 1;
    if (payoffAt < 0) {
      const before = Math.ceil(chargeLeft);
      fin.updatePush(dt, player, tl);
      if (fin.chargePhase === 'armed') {
        chargeLeft -= dt;
        // Short, level beeps from the device: slow, then quicker as the fuse burns down.
        chargeBeepAt -= dt;
        if (chargeBeepAt <= 0) {
          chargeBeepAt = chargeLeft > 20 ? 1.0 : chargeLeft > 8 ? 0.5 : 0.25;
          audio?.playChargeBeep?.(fin.getChargePosition(), { urgent: chargeLeft <= 8 });
        }
        if (chargeLeft <= 0) {
          const at = fin.detonateInPlace();
          if (at) blastFeedback(at, { size: 1.4, shake: 1 });
          player.applyDamage?.(10000, { sourceId: 'charge', timeline: tl });
          return;
        }
        if (Math.ceil(chargeLeft) !== before) syncHudObjective();
      } else {
        // Over the edge. The fall, the blast and the sinking play out in the world; with cutscenes
        // on the sendoff frames them and hands straight on to the outro at the crew door.
        payoffAt = 0;
        syncHudObjective();
        if (cutscenes?.canPlay('sendoff')) {
          payoffInScene = cutscenes.play('sendoff', { onEnd: finishFinale });
        }
        if (!payoffInScene) hud?.radio?.('ASF', 'Charge over the side. It is coming down on the deck.');
      }
      return;
    }
    updatePayoff(dt);
    if (!payoffInScene && payoffBlown && fin.cutterAge >= PAYOFF_HOLD) finishFinale();
  }

  /** The charge's fall and the cutter going up; runs in play and under the sendoff scene. */
  function updatePayoff(dt) {
    const fin = s4Section?.finale;
    if (!fin || payoffAt < 0) return;
    payoffAt += dt;
    if (!payoffBlown && fin.chargePhase === 'detonated') {
      payoffBlown = true;
      blastFeedback(fin.getChargePosition(), { size: 2.2, shake: 1 });
      if (!payoffInScene) {
        audio?.playSting?.('cutterBlast', { volume: 0.85 });
        hud?.banner?.('DIRECT HIT', 'ASF CUTTER');
      }
    }
  }

  /**
   * The finale is done (scene ended or skipped, or the in play payoff has had its moment): the
   * cutter is at the bottom, Holt is at Wren's open door, and walking in plays the outro.
   */
  function finishFinale() {
    if (!active || getStepDef(stepIndex).id !== 'charge') return;
    const fin = s4Section?.finale;
    if (fin && !fin.cutterGone) fin.setSpent();
    payoffInScene = false;
    applyTimeline(1, { renderNow: false });
    const sp = S4_SPAWNS.crewDoor;
    player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
    cameraRig?.snap(player);
    syncLightingZoneForPlayer();
    advanceStep();
  }

  /** Set piece beats of the outro: the crew door slams on cue, the wreck burns for the last shot. */
  function onOutroEvent(id) {
    if (id === 'outro_start') s4Section?.holdCrewDoor?.(true);
    else if (id === 'door_slam') s4Section?.slamCrewDoor?.();
    else if (id === 'wreck_on') s4Section?.finale?.setWreck?.(true);
  }

  function endOutroStaging() {
    outroPlaying = false;
    s4Section?.finale?.setWreck?.(false);
    s4Section?.setCrewDoorOpen?.(true, { immediate: true });
  }

  function endOutro() {
    endOutroStaging();
    showCallout('crew_door');
  }

  /**
   * Called every frame a cutscene holds the world still: keeps the finale's set piece moving
   * (fall, blast, fire, sinking) under the sendoff, and the crew door and the wreck under the outro.
   */
  function tickCinematic(dt) {
    if (!active || dt <= 0) return;
    if (outroPlaying) s4Section?.tick?.(dt);
    if (!payoffInScene) return;
    s4Section?.tick?.(dt);
    updatePayoff(dt);
    updateBlastLight(dt);
  }

  /**
   * Harbour fights per step. The intake hall wakes on the intake step and fights on while the
   * player is on the breakwater (it is still in sight); a checkpoint load starts every fight fresh.
   */
  function applyHarbourEnemies(stepId, rebuild) {
    if (!enemies) return;
    const idx = stepIndexOf(stepId);
    if (idx < INTAKE_STEP_INDEX) {
      intakeStarted = false;
      hallCallDone = false;
    }
    if (stepId === 'intake_cross' && (rebuild || !intakeStarted)) {
      intakeStarted = true;
      reinfReleased = false;
      hallCallDone = false;
      intakeSeconds = 0;
      // The 2411 quay sees Holt come through the shutter; the 2650 hall waits for him to shift in.
      enemies.activateGroup(S4_INTAKE_THEN_GROUP, { alertPlayer: true, resetBeforeActivate: true });
      enemies.activateGroup(S4_INTAKE_NOW_GROUP, { alertPlayer: false, resetBeforeActivate: true });
      enemies.deactivateGroup(S4_REINF_GROUP);
    } else if (idx < INTAKE_STEP_INDEX || idx >= LAMP_STACK_STEP_INDEX || (rebuild && idx >= BREAKWATER_STEP_INDEX)) {
      enemies.deactivateGroup(S4_INTAKE_THEN_GROUP);
      enemies.deactivateGroup(S4_INTAKE_NOW_GROUP);
      enemies.deactivateGroup(S4_REINF_GROUP);
    }
    if (stepId === 'breakwater') {
      enemies.activateGroup(S4_BREAKWATER_GROUP, { alertPlayer: false, resetBeforeActivate: true });
    } else if (idx < BREAKWATER_STEP_INDEX || idx >= LAMP_STACK_STEP_INDEX) {
      enemies.deactivateGroup(S4_BREAKWATER_GROUP);
    }
  }

  /** The intake hall's beats: the 2650 gantry calls Holt out, then the reserve comes up. */
  function updateIntakeFight(dt) {
    if (!intakeStarted || stepIndex < INTAKE_STEP_INDEX || stepIndex >= LAMP_STACK_STEP_INDEX) return;
    intakeSeconds += dt;
    const tl = getTimeline ? getTimeline() : 0;
    if (!hallCallDone && tl === 1 && stepIndex === INTAKE_STEP_INDEX && countAlive(S4_INTAKE_NOW_GROUP) > 0 && player.pos.x > 40.6) {
      hallCallDone = true;
      hud?.radio?.('ASF', 'Gantry, he is in the hall. Hold the trench.');
    }
    if (reinfReleased) return;
    const alive = countAlive(S4_INTAKE_THEN_GROUP) + countAlive(S4_INTAKE_NOW_GROUP);
    if (alive <= REINF_AT_ALIVE || intakeSeconds >= REINF_AFTER_SECONDS) {
      reinfReleased = true;
      enemies?.activateGroup(S4_REINF_GROUP, { alertPlayer: true, resetBeforeActivate: true });
      hud?.banner?.('REINFORCEMENTS', 'BREAKWATER AND CULVERT');
      hud?.radio?.('ASF', 'Second section, up the breakwater. Both sides of it.');
      syncHudObjective();
    }
  }

  /** Each crew cache in Harbour Works tops up both weapons once per run/checkpoint reset. */
  function updateCache() {
    if (!weapon?.restock || stepIndex < PUMP_GALLERY_STEP_INDEX) return;
    const tl = getTimeline ? getTimeline() : 1;
    for (let i = 0; i < S4_CACHES.length; i++) {
      const c = S4_CACHES[i];
      if (cachesUsed[c.id] || c.timeline !== tl) continue;
      if (Math.hypot(player.pos.x - c.x, player.pos.z - c.z) > c.radius || player.pos.y > 1.2) continue;
      cachesUsed[c.id] = true;
      const added = weapon.restock();
      audio?.playAmmoPickup?.();
      events?.emit('pickup', {
        id: `cache-${c.id}`,
        kind: 'ammo',
        smg: added,
        pistol: 0,
        restock: true,
        amount: added,
        timeline: tl,
      });
      hud?.hint?.('Crew cache: ammunition topped up.', 2.6);
      hud?.sync();
      break;
    }
  }

  /**
   * Configures the side door, enemies, weapon ammo, guidance marker,
   * and shift lock for a mission step.
   */
  function enterStep(
    nextIndex,
    { teleport = false, fromCheckpoint = false, immediateDoor = false } = {}
  ) {
    stepIndex = Math.max(0, Math.min(SEALING_STEPS.length - 1, nextIndex));
    const step = getStepDef(stepIndex);
    escapementUnlocked = stepIndex >= FIRST_SHIFT_STEP_INDEX;
    firstShiftDone = stepIndex > FIRST_SHIFT_STEP_INDEX;
    sectionComplete = step.id === 'arcade_exited' || step.id === 'scrubber_entrance' || step.id === 'crew_door';
    stepTime = 0;
    ending = false;
    endShown = false;
    endFade = 0;

    if (step.id === 'cross_arcade') {
      // Show the short guidance marker pointing through the sunlit THEN arcade.
      s2Section?.triggerGuidanceBeat?.(8.0);
    } else if (stepIndex <= ARCADE_EXITED_STEP_INDEX) {
      s2Section?.clearGuidance?.();
    }

    applyMarketState(step.id, { reset: teleport || fromCheckpoint });

    if (teleport && player) {
      const targetTimeline =
        fromCheckpoint && lastCheckpoint
          ? lastCheckpoint.timeline
          : getDefaultTimelineForStep(step.id);
      applyTimeline(targetTimeline, { renderNow: false });
      const sp =
        fromCheckpoint && lastCheckpoint ? lastCheckpoint.spawn : getSpawnForStep(step.id);
      const col = getCollision ? getCollision() : null;
      player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, col);
      cameraRig?.snap(player);
      syncLightingZoneForPlayer();
    }
    // After the teleport, so alerted troopers head for where the player is now.
    applyHarbourState(step.id, { immediate: teleport || fromCheckpoint || immediateDoor, rebuild: teleport || fromCheckpoint });
    applyCorridorState(step.id, {
      rebuild: teleport || fromCheckpoint,
      fromCheckpoint,
      immediateDoor,
    });

    // Auto-save checkpoints at key section boundaries (S1 start, bulkhead/checkpoint 1, market/checkpoint 2).
    if (
      !fromCheckpoint &&
      (step.id === 'wake' ||
        step.id === 'bulkhead_corner' ||
        step.id === 'first_shift' ||
        step.id === 'arcade_exited' ||
        step.id === 'market_clear' ||
        step.id === 'scrubber_entrance' ||
        step.id === 'pump_gallery' ||
        step.id === 'breakwater' ||
        step.id === 'lamp_stack' ||
        step.id === 'charge')
    ) {
      checkpoint(getSpawnForStep(step.id));
    }

    // The wake-up callout waits for the first live frame, see beginWake.
    // Cutscenes only play when the player walks into a step: MID on first contact, OUTRO at the end.
    const walkedIn = !teleport && !fromCheckpoint;
    let calloutDeferred = false;
    if (step.id === 'ration_contact' && walkedIn) {
      cutscenes?.play('spotted');
    } else if (step.id === 'crew_door' && walkedIn && cutscenes?.canPlay('outro')) {
      outroPlaying = true; // before play(), which already runs the scene's first cues
      calloutDeferred = cutscenes.play('outro', { onEnd: endOutro, onEvent: onOutroEvent });
      if (!calloutDeferred) outroPlaying = false;
    }
    if (step.id !== 'wake' && !calloutDeferred) showCallout(step.id);

    syncHudObjective();
    hud?.sync();
    return getState();
  }

  function advanceStep() {
    if (!active) return getState();
    if (stepIndex >= SEALING_STEPS.length - 1) return getState();
    return enterStep(stepIndex + 1, { teleport: false });
  }

  function start({ fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
    active = true;
    cutscenes?.cancel();
    ending = false;
    endShown = false;
    endFade = 0;
    runStats.seconds = 0;
    runStats.kills = 0;
    runStats.shifts = 0;
    runStats.deaths = 0;
    if (fresh) {
      clearCheckpoint();
      cutscenes?.reset();
    }

    // Keep Merrow sandbox enemies dormant during S1 and S2 so combat & HUD stay clean.
    enemies?.deactivateGroup('merrow');
    resetMissionPickups();

    const saved = useSavedCheckpoint && !fresh ? readCheckpointFromStorage() : null;
    if (saved) {
      player?.refillArmor();
      lastCheckpoint = saved;
      enterStep(saved.stepIndex, { teleport: true, fromCheckpoint: true, immediateDoor: true });
    } else {
      player?.resetArmor();
      enterStep(0, { teleport: true, fromCheckpoint: false, immediateDoor: true });
    }

    if (renderNow && post) {
      post.render(1 / 60);
    }
    return getState();
  }

  function stop({ restoreSandbox = true } = {}) {
    cutscenes?.cancel();
    // Left in the middle of the finale: put its set pieces back.
    if (outroPlaying) endOutroStaging();
    payoffInScene = false;
    payoffAt = -1;
    // Only a running mission fades the blast flash, so a restart mid blast has to hand its light back.
    blastLight = 0;
    lighting?.setBlastLight?.(null, 0);
    introPending = false;
    active = false;
    escapementUnlocked = false;
    firstShiftDone = false;
    sectionComplete = false;
    wakeFade = 0;
    updateHint();
    enemies?.deactivateGroup(S1_CONTACT_GROUP);
    enemies?.deactivateGroup(S1_PUSH_GROUP);
    enemies?.deactivateGroup(S3_WAVE1_GROUP);
    enemies?.deactivateGroup(S3_WAVE2_GROUP);
    pickups?.setGroupActive(S1_ARMOR_GROUP, false);
    pickups?.setGroupActive(S3_ARMOR_GROUP, false);
    s3Section?.setExitGuideVisible?.(false);
    s4Section?.setBackDoorShut?.(false, { immediate: true });
    s4Section?.setCrewDoorOpen?.(false, { immediate: true });
    for (const g of S4_GROUPS) enemies?.deactivateGroup(g);
    pickups?.setGroupActive(S4_ARMOR_GROUP, false);
    pickups?.clearAmmoDrops?.();
    intakeStarted = false;
    s1Section?.setSideDoorOpen(false, { immediate: true });
    s1Section?.clearBreachWarning?.();
    s2Section?.clearGuidance?.();
    if (restoreSandbox) {
      enemies?.activateGroup('merrow', { alertPlayer: false, resetBeforeActivate: true });
      pickups?.resetGroup('merrow', { active: true });
    }
    syncHudObjective();
    hud?.sync();
    return getState();
  }

  function skipTo(stepIdOrIndex, { teleport = true, renderNow = true } = {}) {
    const idx = resolveStepIndex(stepIdOrIndex);
    if (idx === -1) {
      return { ok: false, reason: `Unknown mission step: ${stepIdOrIndex}`, state: getState() };
    }
    cutscenes?.cancel();
    if (outroPlaying) endOutroStaging();
    if (!active) {
      active = true;
      enemies?.deactivateGroup('merrow');
    }
    player?.refillArmor();
    resetMissionPickups();
    const nextState = enterStep(idx, { teleport, immediateDoor: true });
    // Always store a checkpoint at the skipped-to step so respawn tests match this section state.
    checkpoint(getSpawnForStep(SEALING_STEPS[idx].id));
    if (renderNow && post) {
      post.render(1 / 60);
    }
    return { ok: true, state: nextState };
  }

  function completeStep({ renderNow = true } = {}) {
    if (!active) {
      return { ok: false, reason: 'Mission is not active', state: getState() };
    }
    const step = getStepDef(stepIndex);
    if (step.id === 'ration_contact') {
      enemies?.deactivateGroup(S1_CONTACT_GROUP);
    } else if (step.id === 'first_shift') {
      firstShiftDone = true;
      enemies?.deactivateGroup(S1_PUSH_GROUP);
    } else if (step.id === 'market_wave1') {
      enemies?.deactivateGroup(S3_WAVE1_GROUP);
    } else if (step.id === 'market_wave2') {
      enemies?.deactivateGroup(S3_WAVE2_GROUP);
    }
    if (stepIndex < SEALING_STEPS.length - 1) {
      enterStep(stepIndex + 1, { teleport: false });
    }
    if (renderNow && post) {
      post.render(1 / 60);
    }
    return { ok: true, state: getState() };
  }

  /**
   * Resets the current section to the last saved checkpoint (used on death respawn
   * and debug resetSection). Restores player health, armor, pickups, weapon, enemies, and door.
   */
  function handleRespawn() {
    if (!active) return false;
    runStats.deaths += 1;
    const cp = lastCheckpoint || readCheckpointFromStorage() || checkpoint(S1_SPAWNS.entrance);
    lastCheckpoint = cp;

    time?.reset();
    audio?.setTimeScale?.(1.0);
    player.refillArmor();
    player.resetHealth();
    resetMissionPickups();
    post?.setDeathFade?.(0);

    // Restore timeline and player position from checkpoint.
    applyTimeline(cp.timeline, { renderNow: false });
    const col = getCollision ? getCollision() : null;
    player.teleport(cp.spawn.x, cp.spawn.y, cp.spawn.z, cp.spawn.yaw, cp.spawn.pitch, col);
    cameraRig?.snap(player);
    syncLightingZoneForPlayer();

    // Reset weapon cleanly before entering the checkpoint step (the opening sets its own partial magazine).
    weapon?.reset({ nextAmmo: 30, nextReserve: OPEN_RESERVE });

    const idx = resolveStepIndex(cp.stepId);
    enterStep(idx === -1 ? 0 : idx, {
      teleport: false,
      fromCheckpoint: true,
      immediateDoor: true,
    });

    events?.emit('playerRespawned', {
      health: player.health,
      maxHealth: player.maxHealth,
      spawn: { ...cp.spawn },
      timeline: getTimeline ? getTimeline() : cp.timeline,
      checkpoint: { ...cp, spawn: { ...cp.spawn } },
    });
    // The HUD wipes its transient lines on respawn, so the prompt has to be sent again.
    shownHint = '';
    updateHint();
    return true;
  }

  function getDenyMessage() {
    return getStepDef(stepIndex).id === 'bulkhead_corner' ? SHIFT_CYCLING_MESSAGE : SHIFT_LOCKED_MESSAGE;
  }

  // Install the mission shift gate on shift.js:
  // Blocks shifting inside the S1 ration corridor until the player is cornered at the bulkhead.
  if (shift?.setGate) {
    shift.setGate(() => {
      if (!active || escapementUnlocked) return null;
      if (player && player.pos.x >= S1_BOUNDS.zoneCutoffX) return null;
      return {
        locked: true,
        message: getDenyMessage(),
        messageDuration: 2.5,
      };
    });
  }

  // Event listeners for step completion triggers (first shift beat, kills).
  const unsubs = [];
  if (shift?.on) {
    unsubs.push(
      shift.on('shift', (payload) => {
        if (!active) return;
        runStats.shifts += 1;
        const step = getStepDef(stepIndex);
        if (step.id === 'first_shift' && payload?.to === 0) {
          // One-time first shift beat: existing surge is playing via shift.js; reveal arcade guidance marker.
          firstShiftDone = true;
          advanceStep();
        }
      })
    );
  }

  if (events) {
    unsubs.push(
      events.on('kill', () => {
        if (!active) return;
        runStats.kills += 1;
        const step = getStepDef(stepIndex);
        if (step.id === 'market_wave1' || step.id === 'market_wave2') {
          checkWaveClear();
          return;
        }
        if (step.id === 'ration_contact') checkContactBroken();
        if (step.id === 'intake_cross' || step.id === 'breakwater' || step.id === 'last_stand') syncHudObjective();
      })
    );
  }

  // First contact is over once two of the three are down or the player has run past them.
  function checkContactBroken() {
    const { x, z } = player.pos;
    const passed = x >= S1_TRIGGERS.contactPassX && x <= S1_BOUNDS.maxX && z >= S1_BOUNDS.minZ && z <= S1_BOUNDS.maxZ;
    if (passed || countAlive(S1_CONTACT_GROUP) <= 1) {
      advanceStep();
    } else {
      syncHudObjective();
    }
  }

  // Advances the wave steps once their group is down; otherwise refreshes the remaining count.
  function checkWaveClear() {
    const step = getStepDef(stepIndex);
    if (step.id !== 'market_wave1' && step.id !== 'market_wave2') return;
    const groupId = step.id === 'market_wave1' ? S3_WAVE1_GROUP : S3_WAVE2_GROUP;
    if (countAlive(groupId) === 0) {
      advanceStep();
    } else {
      syncHudObjective();
    }
  }

  function tick(dt) {
    // Always animate dynamic section geometry (sliding side door, guidance markers).
    s1Section?.tick?.(dt);
    s2Section?.tick?.(dt);
    s3Section?.tick?.(dt);
    s4Section?.tick?.(dt);
    if (podSection && player) {
      podSection.tick(dt, player);
      if (active && stepIndex > 0 && !podSection.doorClosed && player.pos.x > POD_EXIT_X) podSection.setDoorClosed(true);
    }

    // Keep pooled lighting zone synced with player location.
    syncLightingZoneForPlayer();

    if (!active || !player || player.dead) return;
    if (!introPending) podSection?.updateLights(lighting, player);

    // Update device-specific prompts if the active input device changed.
    const curDevice = input ? input.activeDevice : 'kbm';
    if (curDevice !== lastDevice) {
      lastDevice = curDevice;
      syncHudObjective();
    }

    const step = getStepDef(stepIndex);
    const { x: px, z: pz } = player.pos;
    const inCorridor = px <= S1_BOUNDS.zoneCutoffX && pz >= S1_BOUNDS.minZ - 0.4 && pz <= S1_BOUNDS.maxZ + 0.4;
    if (dt > 0 && step.id === 'wake' && !wakeStarted) {
      // INTRO plays on the first live frame, before the wake-up beat. It runs once per run.
      if (introPending) return;
      if (cutscenes?.canPlay('intro')) {
        introPending = cutscenes.play('intro', {
          onEnd: () => {
            introPending = false;
            if (active && getStepDef(stepIndex).id === 'wake') beginWake();
          },
        });
        if (introPending) return;
      }
    }
    if (dt > 0) {
      stepTime += dt;
      if (!endShown) runStats.seconds += dt;
      if (step.id === 'wake' && !wakeStarted) beginWake();
      if (stepIndex <= FIRST_SHIFT_STEP_INDEX) openSeconds += dt;
      if (wakeFade > 0) wakeFade = Math.max(0, wakeFade - dt / WAKE_FADE_SECONDS);
    }
    updateHint(dt);

    if (step.id === 'wake') {
      // The ASF come for Holt when they step out of the pod room, or after a while regardless.
      if (wakeStarted && (player.pos.x > WAKE_END_X || stepTime >= WAKE_MAX_SECONDS)) {
        advanceStep();
      }
    } else if (step.id === 'ration_contact') {
      // Polled as well, for running past the troopers and for debug killAllEnemies().
      if (stepTime >= S1_TRIGGERS.contactTimeoutSeconds) advanceStep();
      else checkContactBroken();
    } else if (step.id === 'push_through') {
      warnBreach();
      if ((inCorridor && px >= S1_TRIGGERS.breachX) || stepTime >= S1_TRIGGERS.breachOpenSeconds) releaseWave2();
      // Corner behind a player who pushes on, or flush out one who hangs back.
      if ((inCorridor && player.pos.x >= S1_TRIGGERS.breachX) || stepTime >= S1_TRIGGERS.breachDelaySeconds) {
        advanceStep();
      }
    } else if (step.id === 'bulkhead_corner') {
      const hold = countAlive(S1_PUSH_GROUP) > 0 ? CORNER_HOLD_SECONDS : CORNER_CLEAR_SECONDS;
      if (stepTime >= hold && inCorridor && player.pos.x >= S1_TRIGGERS.bulkheadReachX) {
        advanceStep();
      }
    } else if (step.id === 'cross_arcade') {
      const tl = getTimeline ? getTimeline() : 0;
      if (tl === 0 && player.pos.x >= S2_TRIGGERS.arcadeExitX) {
        advanceStep();
      }
    } else if (step.id === 'arcade_exited') {
      // Stepping into the market street starts the first wave.
      if (player.pos.x >= S3_TRIGGERS.marketEngageX) {
        advanceStep();
      }
    } else if (step.id === 'market_wave1' || step.id === 'market_wave2') {
      // Defensive check in case enemies were removed via debug killAllEnemies().
      checkWaveClear();
    } else if (step.id === 'market_clear') {
      const tl = getTimeline ? getTimeline() : 0;
      if (tl === 1 && player.pos.x >= S3_TRIGGERS.scrubberEnterX) {
        advanceStep();
      }
    } else if (step.id === 'scrubber_entrance') {
      const tl = getTimeline ? getTimeline() : 0;
      if (tl === 1 && player.pos.x >= S4_TRIGGERS.galleryEnterX) advanceStep();
    } else if (step.id === 'pump_gallery') {
      if (player.pos.x >= S4_TRIGGERS.intakeEnterX) advanceStep();
    } else if (step.id === 'intake_cross') {
      if (player.pos.x >= S4_TRIGGERS.breakwaterEnterX) advanceStep();
    } else if (step.id === 'breakwater') {
      if (player.pos.x >= S4_TRIGGERS.stackEnterX) advanceStep();
    } else if (step.id === 'crew_door') {
      updateEnding(dt);
    } else if (step.id === 'lamp_stack') {
      const tl = getTimeline ? getTimeline() : 0;
      const d = S4_TRIGGERS.crewDoor;
      const { x, z } = player.pos;
      if (tl === 1 && x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ && player.pos.y < 1.0) advanceStep();
    } else if (step.id === 'last_stand') {
      updateLastStand(dt);
    } else if (step.id === 'charge') {
      updateChargeStep(dt);
    }
    updateBlastLight(dt);
    updateCache();
    updateIntakeFight(dt);
    // Safety net: anything that ends up below the world counts as a fall, and the fall kills.
    if (player.pos.y < FALL_OUT_Y) {
      player.applyDamage?.(10000, { sourceId: 'fall', timeline: getTimeline ? getTimeline() : null });
    }
  }

  function getState() {
    const step = getStepDef(stepIndex);
    return {
      active,
      missionId: 'the-sealing',
      sectionId: step.sectionId,
      sectionTitle: step.sectionTitle,
      stepId: step.id,
      stepIndex,
      stepLabel: step.label,
      objective: getObjectiveLine(),
      contactRemaining: countAlive(S1_CONTACT_GROUP),
      pushRemaining: countAlive(S1_PUSH_GROUP),
      openSeconds: Number(openSeconds.toFixed(2)),
      escapementUnlocked,
      firstShiftDone,
      guidanceActive: Boolean(s2Section?.guidanceActive),
      exitGuideActive: Boolean(s3Section?.exitGuideActive),
      backDoorShut: Boolean(s4Section?.backDoorShut),
      intakeThenRemaining: countAlive(S4_INTAKE_THEN_GROUP),
      intakeNowRemaining: countAlive(S4_INTAKE_NOW_GROUP),
      reinfReleased,
      reinfRemaining: countAlive(S4_REINF_GROUP),
      breakwaterRemaining: countAlive(S4_BREAKWATER_GROUP),
      crewDoorOpen: Boolean(s4Section?.crewDoorOpen),
      runStats: { ...runStats, seconds: Math.round(runStats.seconds) },
      ending,
      endShown,
      endFade: Number(endFade.toFixed(3)),
      standTime: Number(standTime.toFixed(2)),
      breached: Boolean(s4Section?.finale?.breached),
      breachAt: Number(breachAt.toFixed(2)),
      standWave2Released,
      revealAt: Number(revealAt.toFixed(2)),
      stackRemaining:
        countAlive(S4_STACK_W1_GROUP) + countAlive(S4_STACK_DECK_GROUP) + countAlive(S4_STACK_W2_GROUP),
      chargeLeft: Number(chargeLeft.toFixed(2)),
      chargePhase: s4Section?.finale?.chargePhase ?? null,
      chargeX: Number((s4Section?.finale?.chargeX ?? 0).toFixed(3)),
      chargePushing: Boolean(s4Section?.finale?.pushing),
      cutterGone: Boolean(s4Section?.finale?.cutterGone),
      cacheUsed: cachesUsed.gallery,
      cachesUsed: { ...cachesUsed },
      wave1Remaining: countAlive(S3_WAVE1_GROUP),
      wave2Remaining: countAlive(S3_WAVE2_GROUP),
      sectionComplete,
      sideDoorOpen: Boolean(s1Section?.sideDoorOpen),
      breachWarning: Boolean(s1Section?.breachWarning),
      denyMessage: getDenyMessage(),
      checkpointKey: CHECKPOINT_STORAGE_KEY,
      checkpoint: lastCheckpoint
        ? { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } }
        : null,
      steps: SEALING_STEPS.map((s) => s.id),
      spawns: {
        ...S1_SPAWNS,
        s1: S1_SPAWNS,
        s2: S2_SPAWNS,
        s3: S3_SPAWNS,
        s4: S4_SPAWNS,
      },
    };
  }

  function dispose() {
    for (const unsub of unsubs) unsub();
    unsubs.length = 0;
    shift?.setGate?.(null);
  }

  return {
    get isActive() {
      return active;
    },
    get state() {
      return getState();
    },
    /** 1 = black, 0 = clear: main.js feeds it to the existing death fade uniform. */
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
    tickCinematic,
    checkpoint,
    clearCheckpoint,
    resetSection: handleRespawn,
    handleRespawn,
    tick,
    dispose,
  };
}
