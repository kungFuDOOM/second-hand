import {
  S1_ARMOR_SPECS,
  S1_BOUNDS,
  S1_ENEMY_SPECS,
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

export const CHECKPOINT_STORAGE_KEY = 'sh-sealing-checkpoint';
export const SHIFT_LOCKED_MESSAGE = 'The Escapement is locked. Reach the bulkhead.';
export const FIRST_SHIFT_OBJECTIVE = 'Shift. The wall is a door in 2411.';

export const SEALING_STEPS = Object.freeze([
  Object.freeze({
    id: 'move_to_spot',
    label: 'move to marked spot',
    sectionId: 's1-ration-corridor',
    sectionTitle: 'Ration Corridor',
  }),
  Object.freeze({
    id: 'shoot_targets',
    label: 'shoot three target plates',
    sectionId: 's1-ration-corridor',
    sectionTitle: 'Ration Corridor',
  }),
  Object.freeze({
    id: 'reload_weapon',
    label: 'reload weapon',
    sectionId: 's1-ration-corridor',
    sectionTitle: 'Ration Corridor',
  }),
  Object.freeze({
    id: 'clear_ambush',
    label: 'fight salvage crew',
    sectionId: 's1-ration-corridor',
    sectionTitle: 'Ration Corridor',
  }),
  Object.freeze({
    id: 'reach_bulkhead',
    label: 'reach sealed bulkhead',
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
]);

// HUD callouts per step: the big centre banner (title, subtitle) and a radio line (speaker, text).
const STEP_CALLOUTS = Object.freeze({
  move_to_spot: { banner: ['THE SEALING', 'RATION CORRIDOR'], radio: ['CONTROL', 'ESC-2 online. Walk to the marked spot.'] },
  shoot_targets: { radio: ['CONTROL', 'Three plates ahead. Put rounds on them.'] },
  reload_weapon: { radio: ['CONTROL', 'Magazine is nearly dry. Reload.'] },
  clear_ambush: { banner: ['AMBUSH', 'SALVAGE CREW'], radio: ['CONTROL', 'Salvage crew at the side door. Hold the corridor.'] },
  reach_bulkhead: { radio: ['CONTROL', 'Corridor clear. Go to the sealed bulkhead.'] },
  first_shift: { banner: ['FIRST SHIFT', 'THE WALL IS A DOOR IN 2411'], radio: ['CONTROL', 'The Escapement is unlocked. Shift when ready.'] },
  cross_arcade: { radio: ['CONTROL', 'Follow the gold chevrons through the arcade.'] },
  arcade_exited: { banner: ['SECTION 2 COMPLETE', 'MARKET STREET'], radio: ['CONTROL', 'Market ahead. Expect ASF.'] },
  market_wave1: { banner: ['WAVE 1', 'ASF PATROL'], radio: ['ASF', 'Contact. Hold the chokepoint.'] },
  market_wave2: { banner: ['WAVE 2', 'REINFORCEMENTS'], radio: ['ASF', 'Flank them. Walkway and alley.'] },
  market_clear: { banner: ['MARKET CLEAR', 'SHIFT TO NOW'], radio: ['CONTROL', 'The east gate is open in NOW.'] },
  scrubber_entrance: { banner: ['SECTION 3 COMPLETE', 'SCRUBBER HALLS'] },
});

// Where the radar ping and compass marker point for each step (x, z). Steps without one show none.
const STEP_WAYPOINTS = Object.freeze({
  move_to_spot: () => [S1_TRIGGERS.markedSpot.x, S1_TRIGGERS.markedSpot.z],
  reach_bulkhead: () => [S1_TRIGGERS.bulkheadReachX, 0],
  cross_arcade: () => [S2_TRIGGERS.arcadeExitX, 0],
  arcade_exited: () => [S3_TRIGGERS.marketEngageX, 0],
  market_clear: () => [S3_TRIGGERS.scrubberEnterX, 0],
});

// Retained alias for S1 consumers.
export const SEALING_S1_STEPS = SEALING_STEPS;

const S1_TARGET_GROUP = 'sealing-s1';
const S1_ENEMY_GROUP = 'sealing-s1-ambush';
const S1_TARGET_IDS = new Set(S1_TARGET_SPECS.map((t) => t.id));
const S1_ENEMY_IDS = new Set(S1_ENEMY_SPECS.map((e) => e.id));
const S3_WAVE1_GROUP = 'sealing-s3-wave1';
const S3_WAVE2_GROUP = 'sealing-s3-wave2';
const S1_ARMOR_GROUP = 'sealing-s1-armor';
const S3_ARMOR_GROUP = 'sealing-s3-armor';
const stepIndexOf = (id) => SEALING_STEPS.findIndex((st) => st.id === id);
const WAVE1_STEP_INDEX = stepIndexOf('market_wave1');
const FIRST_SHIFT_STEP_INDEX = SEALING_STEPS.findIndex((s) => s.id === 'first_shift');

function cloneSpawn(sp) {
  return {
    x: Number(sp.x) || 0,
    y: Number(sp.y) || 0,
    z: Number(sp.z) || 0,
    yaw: Number(sp.yaw) || 0,
    pitch: Number(sp.pitch) || 0,
  };
}

function getReloadPromptByDevice(device) {
  if (device === 'gamepad') return 'Magazine low. Press X to reload.';
  if (device === 'touch') return 'Magazine low. Tap RLD to reload.';
  return 'Magazine low. Press R to reload.';
}

/**
 * Mission controller for Map 1: "The Sealing".
 * Implements the section/step state machine across:
 * - Section 1: NOW 2650 Ration Corridor tutorial ending at the sealed bulkhead (checkpoint 1)
 * - Section 2: First Shift through the THEN 2411 sunlit stone arcade onto Merrow market street (checkpoint 2)
 * - Section 3: THEN market fight in two ASF patrol waves, then the NOW-only east gate (checkpoint 3)
 *
 * Exposes checkpoints in sessionStorage under "sh-sealing-checkpoint",
 * HUD objective line updates, shift locking until the bulkhead beat,
 * checkpoint respawn on death, and the window.__sh.mission debug surface.
 */
export function createSealingMission({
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
}) {
  const s1Section = level?.extensions?.['sealing-s1'] || null;
  const s2Section = level?.extensions?.['sealing-s2'] || null;
  const s3Section = level?.extensions?.['sealing-s3'] || null;

  // Register S1 range targets and S1 ambush enemy group up front (dormant until mission active
  // so sandbox tests see the original 6 Merrow enemies and 0 new shaders compile at runtime).
  if (targets) {
    targets.addGroup(S1_TARGET_GROUP, S1_TARGET_SPECS, { active: false, stayDown: true });
  }
  if (enemies) {
    enemies.spawnGroup(S1_ENEMY_GROUP, S1_ENEMY_SPECS, { active: false });
    enemies.spawnGroup(S3_WAVE1_GROUP, S3_WAVE1_ENEMY_SPECS, { active: false });
    enemies.spawnGroup(S3_WAVE2_GROUP, S3_WAVE2_ENEMY_SPECS, { active: false });
  }

  pickups?.addGroup(S1_ARMOR_GROUP, S1_ARMOR_SPECS, { active: false });
  pickups?.addGroup(S3_ARMOR_GROUP, S3_ARMOR_SPECS, { active: false });

  let active = false;
  let stepIndex = 0;
  let escapementUnlocked = false;
  let firstShiftDone = false;
  let sectionComplete = false;
  let lastCheckpoint = null;
  let lastDevice = input ? input.activeDevice : 'kbm';
  const targetsHit = new Set();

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
    }
    return -1;
  }

  function getSpawnForStep(stepId) {
    if (stepId === 'move_to_spot') return S1_SPAWNS.entrance;
    if (stepId === 'shoot_targets' || stepId === 'reload_weapon') return S1_SPAWNS.station;
    if (stepId === 'clear_ambush' || stepId === 'reach_bulkhead') return S1_SPAWNS.ambush;
    if (stepId === 'first_shift') return S2_SPAWNS.bulkheadStart;
    if (stepId === 'cross_arcade') return S2_SPAWNS.bulkheadStart;
    if (stepId === 'arcade_exited') return S2_SPAWNS.marketExit;
    if (stepId === 'market_wave1' || stepId === 'market_wave2') return S3_SPAWNS.wave1Start;
    if (stepId === 'market_clear') return S3_SPAWNS.gateApproach;
    if (stepId === 'scrubber_entrance') return S3_SPAWNS.scrubberEntrance;
    return S1_SPAWNS.entrance;
  }

  function getDefaultTimelineForStep(stepId) {
    return stepId === 'move_to_spot' ||
      stepId === 'shoot_targets' ||
      stepId === 'reload_weapon' ||
      stepId === 'clear_ambush' ||
      stepId === 'reach_bulkhead' ||
      stepId === 'first_shift' ||
      stepId === 'scrubber_entrance'
      ? 1
      : 0;
  }

  // Checkpoint number each step belongs to (0 = none): 1 bulkhead, 2 market, 3 scrubber entrance.
  function getCheckpointNumberForStep(stepId) {
    if (stepId === 'first_shift') return 1;
    if (stepId === 'scrubber_entrance') return 3;
    const idx = stepIndexOf(stepId);
    return idx >= stepIndexOf('arcade_exited') ? 2 : 0;
  }

  function countAlive(groupId) {
    if (!enemies) return 0;
    return enemies.getGroup(groupId).filter((e) => e.active && e.state !== 'DEAD').length;
  }

  function getObjectiveLine() {
    if (!active) return '';
    const step = getStepDef(stepIndex);
    const device = input ? input.activeDevice : 'kbm';
    switch (step.id) {
      case 'move_to_spot':
        return 'Move to the marked queue station.';
      case 'shoot_targets':
        return `Shoot the three target plates (${targetsHit.size}/${S1_TARGET_SPECS.length}).`;
      case 'reload_weapon':
        return getReloadPromptByDevice(device);
      case 'clear_ambush':
        return 'Clear the salvage crew ambush.';
      case 'reach_bulkhead':
        return 'Reach the sealed bulkhead.';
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
        return 'Scrubber halls entrance reached.';
      default:
        return '';
    }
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
          : 'THE SEALING';
    hud.setObjective(getObjectiveLine(), { kicker, visible: true });
    const wp = STEP_WAYPOINTS[step.id]?.();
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
    const cpTimeline =
      step.id === 'first_shift' || step.id === 'scrubber_entrance'
        ? 1
        : stepIndex >= stepIndexOf('cross_arcade')
          ? 0
          : getTimeline
            ? getTimeline()
            : 1;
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
    pickups?.setGroupActive('merrow', false);
    pickups?.resetGroup(S1_ARMOR_GROUP, { active: true });
    pickups?.resetGroup(S3_ARMOR_GROUP, { active: true });
  }

  function syncLightingZoneForPlayer() {
    if (!lighting || !player) return;
    if (player.pos.x < S1_BOUNDS.zoneCutoffX) {
      lighting.setZone('ration-corridor');
    } else if (player.pos.x < S2_BOUNDS.zoneCutoffX) {
      lighting.setZone('then-arcade');
    } else {
      lighting.setZone('merrow');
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

  /**
   * Configures world, targets, side door, enemies, weapon ammo, guidance marker,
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
    sectionComplete = step.id === 'arcade_exited' || step.id === 'scrubber_entrance';

    // Keep S1 corridor targets visible while in S1/S2 so the corridor stays populated if revisited.
    targets?.setGroupActive(S1_TARGET_GROUP, true);

    if (step.id === 'move_to_spot') {
      targetsHit.clear();
      targets?.resetGroup(S1_TARGET_GROUP);
      s1Section?.setSideDoorOpen(false, { immediate: true });
      s2Section?.clearGuidance?.();
      enemies?.deactivateGroup(S1_ENEMY_GROUP);
      if (teleport) {
        weapon?.reset({ nextAmmo: 30, nextReserve: 120 });
      }
    } else if (step.id === 'shoot_targets') {
      targetsHit.clear();
      targets?.resetGroup(S1_TARGET_GROUP);
      s1Section?.setSideDoorOpen(false, { immediate: immediateDoor });
      s2Section?.clearGuidance?.();
      enemies?.deactivateGroup(S1_ENEMY_GROUP);
    } else if (step.id === 'reload_weapon') {
      s1Section?.setSideDoorOpen(false, { immediate: immediateDoor });
      s2Section?.clearGuidance?.();
      enemies?.deactivateGroup(S1_ENEMY_GROUP);
      // Force a real low magazine so the reload prompt is genuine.
      const w = weapon ? weapon.getState() : null;
      const nextReserve = Math.max(w ? w.reserve : 120, 90);
      weapon?.setAmmo(3, nextReserve);
    } else if (step.id === 'clear_ambush') {
      s1Section?.setSideDoorOpen(true, { immediate: immediateDoor });
      s2Section?.clearGuidance?.();
      enemies?.activateGroup(S1_ENEMY_GROUP, {
        alertPlayer: true,
        resetBeforeActivate: true,
      });
    } else if (step.id === 'reach_bulkhead') {
      s1Section?.setSideDoorOpen(true, { immediate: true });
      s2Section?.clearGuidance?.();
      if (teleport) {
        enemies?.deactivateGroup(S1_ENEMY_GROUP);
      }
    } else if (step.id === 'first_shift') {
      s1Section?.setSideDoorOpen(true, { immediate: true });
      s2Section?.clearGuidance?.();
      if (teleport) {
        enemies?.deactivateGroup(S1_ENEMY_GROUP);
      }
    } else if (step.id === 'cross_arcade') {
      s1Section?.setSideDoorOpen(true, { immediate: true });
      if (teleport) {
        enemies?.deactivateGroup(S1_ENEMY_GROUP);
      }
      // Show the short guidance marker pointing through the sunlit THEN arcade.
      s2Section?.triggerGuidanceBeat?.(8.0);
    } else if (step.id === 'arcade_exited') {
      s1Section?.setSideDoorOpen(true, { immediate: true });
      s2Section?.clearGuidance?.();
      if (teleport) {
        enemies?.deactivateGroup(S1_ENEMY_GROUP);
      }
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

    // Auto-save checkpoints at key section boundaries (S1 start, ambush, bulkhead/checkpoint 1, market/checkpoint 2).
    if (
      !fromCheckpoint &&
      (step.id === 'move_to_spot' ||
        step.id === 'clear_ambush' ||
        step.id === 'first_shift' ||
        step.id === 'arcade_exited' ||
        step.id === 'market_clear' ||
        step.id === 'scrubber_entrance')
    ) {
      checkpoint(getSpawnForStep(step.id));
    }

    const callout = STEP_CALLOUTS[step.id];
    if (callout && hud) {
      if (callout.banner) hud.banner?.(callout.banner[0], callout.banner[1]);
      if (callout.radio) hud.radio?.(callout.radio[0], callout.radio[1]);
    }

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
    if (fresh) {
      clearCheckpoint();
    }

    // Keep Merrow sandbox enemies dormant during S1 and S2 so combat & HUD stay clean.
    enemies?.deactivateGroup('merrow');
    targets?.setGroupActive(S1_TARGET_GROUP, true);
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
    active = false;
    escapementUnlocked = false;
    firstShiftDone = false;
    sectionComplete = false;
    targetsHit.clear();
    targets?.setGroupActive(S1_TARGET_GROUP, false);
    enemies?.deactivateGroup(S1_ENEMY_GROUP);
    enemies?.deactivateGroup(S3_WAVE1_GROUP);
    enemies?.deactivateGroup(S3_WAVE2_GROUP);
    pickups?.setGroupActive(S1_ARMOR_GROUP, false);
    pickups?.setGroupActive(S3_ARMOR_GROUP, false);
    s3Section?.setExitGuideVisible?.(false);
    s1Section?.setSideDoorOpen(false, { immediate: true });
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
    if (!active) {
      active = true;
      enemies?.deactivateGroup('merrow');
      targets?.setGroupActive(S1_TARGET_GROUP, true);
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
    if (step.id === 'shoot_targets') {
      for (const id of S1_TARGET_IDS) targetsHit.add(id);
    } else if (step.id === 'clear_ambush') {
      enemies?.deactivateGroup(S1_ENEMY_GROUP);
    } else if (step.id === 'first_shift') {
      firstShiftDone = true;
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
   * and debug resetSection). Restores player health, armor, pickups, weapon, enemies, targets, and door.
   */
  function handleRespawn() {
    if (!active) return false;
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

    // Reset weapon cleanly before entering the checkpoint step (which applies low-mag if needed).
    weapon?.reset({ nextAmmo: 30, nextReserve: 120 });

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
    return true;
  }

  // Install the mission shift gate on shift.js:
  // Blocks shifting inside the S1 ration corridor until the bulkhead beat unlocks the Escapement.
  if (shift?.setGate) {
    shift.setGate(() => {
      if (!active || escapementUnlocked) return null;
      if (player && player.pos.x >= S1_BOUNDS.zoneCutoffX) return null;
      return {
        locked: true,
        message: SHIFT_LOCKED_MESSAGE,
        messageDuration: 2.5,
      };
    });
  }

  // Event listeners for step completion triggers (targets hit, reload, ambush kill, first shift beat).
  const unsubs = [];
  if (shift?.on) {
    unsubs.push(
      shift.on('shift', (payload) => {
        if (!active) return;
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
      events.on('hit', (ev) => {
        if (!active) return;
        const step = getStepDef(stepIndex);
        if (step.id !== 'shoot_targets') return;
        if (ev?.kind === 'steel-plate' && S1_TARGET_IDS.has(ev.targetId)) {
          targetsHit.add(ev.targetId);
          syncHudObjective();
          if (targetsHit.size >= S1_TARGET_SPECS.length) {
            advanceStep();
          }
        }
      })
    );

    unsubs.push(
      events.on('weaponReloaded', () => {
        if (!active) return;
        const step = getStepDef(stepIndex);
        if (step.id === 'reload_weapon') {
          advanceStep();
        }
      })
    );

    unsubs.push(
      events.on('kill', (ev) => {
        if (!active) return;
        const step = getStepDef(stepIndex);
        if (step.id === 'market_wave1' || step.id === 'market_wave2') {
          checkWaveClear();
          return;
        }
        if (step.id !== 'clear_ambush') return;
        if (S1_ENEMY_IDS.has(ev?.targetId)) {
          const remaining = enemies
            ? enemies.getGroup(S1_ENEMY_GROUP).filter((e) => e.active && e.state !== 'DEAD').length
            : 0;
          if (remaining === 0) {
            advanceStep();
          }
        }
      })
    );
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

    // Keep pooled lighting zone synced with player location.
    syncLightingZoneForPlayer();

    if (!active || !player || player.dead) return;

    // Update device-specific prompts if the active input device changed.
    const curDevice = input ? input.activeDevice : 'kbm';
    if (curDevice !== lastDevice) {
      lastDevice = curDevice;
      syncHudObjective();
    }

    const step = getStepDef(stepIndex);
    if (step.id === 'move_to_spot') {
      const sp = S1_TRIGGERS.markedSpot;
      const dist = Math.hypot(player.pos.x - sp.x, player.pos.z - sp.z);
      const passedStation =
        player.pos.x >= sp.passX &&
        player.pos.x <= S1_BOUNDS.maxX &&
        Math.abs(player.pos.z) <= S1_BOUNDS.maxZ;
      if (dist <= sp.radius || passedStation) {
        advanceStep();
      }
    } else if (step.id === 'clear_ambush') {
      // Defensive check in case enemy was killed via debug killAllEnemies().
      const group = enemies ? enemies.getGroup(S1_ENEMY_GROUP) : [];
      if (group.length > 0 && group.every((e) => !e.active || e.state === 'DEAD')) {
        advanceStep();
      }
    } else if (step.id === 'reach_bulkhead') {
      if (
        player.pos.x >= S1_TRIGGERS.bulkheadReachX &&
        player.pos.x <= S1_BOUNDS.zoneCutoffX &&
        Math.abs(player.pos.z) <= S1_BOUNDS.maxZ + 0.4
      ) {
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
      targetsHit: targetsHit.size,
      targetsTotal: S1_TARGET_SPECS.length,
      escapementUnlocked,
      firstShiftDone,
      guidanceActive: Boolean(s2Section?.guidanceActive),
      exitGuideActive: Boolean(s3Section?.exitGuideActive),
      wave1Remaining: countAlive(S3_WAVE1_GROUP),
      wave2Remaining: countAlive(S3_WAVE2_GROUP),
      sectionComplete,
      sideDoorOpen: Boolean(s1Section?.sideDoorOpen),
      denyMessage: SHIFT_LOCKED_MESSAGE,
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
    dispose,
  };
}
