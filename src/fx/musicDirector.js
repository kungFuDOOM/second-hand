/**
 * Picks the music: the Outer Rim track on the menu and in level 1, the cutscene score during scenes.
 * Cutscenes set their own music (director.js), and title or pause leave it as it is.
 *
 * Level 1: silent from the start until the first ASF contact in the ration line atrium (the 2nd area,
 * step 'ration_contact'), then quiet and dull between fights, full and bright in fights, and a
 * crescendo for the final market fight (wave 2) and again for the Lamp Stack finale (the last stand
 * and the charge). The Harbour Works carries the same quiet and fight levels. Wren's crew door
 * ends the level: silent, the outro sets its own music.
 */

const COMBAT_RANGE = 35; // metres
const COMBAT_HOLD_SECONDS = 6;
const POLL_SECONDS = 0.25;
const LEVEL_MUSIC_FROM_STEP = 4; // 'first_shift': entering the 2nd area (First Shift)
const ARCADE_STEP = 5; // 'cross_arcade': the 2nd area's first gunfight
// Crescendo steps: the market's final wave and the Lamp Stack finale.
const CLIMAX_STEPS = new Set(['market_wave2', 'last_stand', 'charge']);
const LEVEL_END_STEP_ID = 'crew_door'; // Wren's crew door: level 1 done

export function createMusicDirector({ audio, player, getEnemies, getTimeline, getMission, isCinematic, isLive, isMenu }) {
  let calm = COMBAT_HOLD_SECONDS;
  let sincePoll = POLL_SECONDS;
  let menuStarted = false;
  let rimStarted = false; // latched once the 2nd area's first gunfight begins

  /** Called from the Tap to Play gesture. */
  function startMenu() {
    menuStarted = true;
    audio.setMusicState('menu');
  }

  function hasAggro() {
    const list = getEnemies()?.getList() ?? [];
    const timeline = getTimeline();
    return list.some(
      (e) =>
        e.timeline === timeline &&
        e.state !== 'IDLE' &&
        e.state !== 'DEAD' &&
        Math.hypot(e.position.x - player.pos.x, e.position.z - player.pos.z) <= COMBAT_RANGE
    );
  }

  return {
    startMenu,
    tick(dt) {
      if (isCinematic()) return;
      if (!isLive()) {
        // Back on the title or pause overlay after play: the menu track, modest.
        if (menuStarted && isMenu?.()) audio.setMusicState('menu');
        return;
      }
      if (player.dead) {
        calm = COMBAT_HOLD_SECONDS;
        audio.setMusicState('off');
        return;
      }
      const mission = getMission?.()?.getState?.();
      const inLevel = mission?.active !== false && mission?.stepIndex !== undefined;
      const step = inLevel ? mission.stepIndex : ARCADE_STEP;
      if (inLevel && step < LEVEL_MUSIC_FROM_STEP) rimStarted = false;
      const levelDone = inLevel && mission.stepId === LEVEL_END_STEP_ID;
      if (levelDone) rimStarted = false;
      sincePoll += dt;
      calm += dt;
      if (sincePoll >= POLL_SECONDS) {
        sincePoll = 0;
        if (hasAggro()) calm = 0;
      }
      // Start trigger: in the 2nd area, the first enemy that engages (or reaching the arcade
      // crossing, where the arcade scouts are). Latched so it keeps playing through calm.
      if (inLevel && !rimStarted && step >= LEVEL_MUSIC_FROM_STEP && !levelDone) {
        if (step >= ARCADE_STEP || calm === 0) rimStarted = true;
      }
      // A mission can call its own music (level 2): 'off', 'climax', or 'auto' by nearby fighting.
      if (inLevel && mission.music) {
        rimStarted = false;
        if (mission.music === 'off') audio.setMusicState('off', { fade: 1.5 });
        else if (mission.music === 'climax') audio.setMusicState('rimClimax');
        else audio.setMusicState(calm < COMBAT_HOLD_SECONDS ? 'rimFight' : 'rimQuiet');
        return;
      }
      if (inLevel && !rimStarted) {
        // Before the level music, gameplay stays without music (level 1 music starts at the
        // 2nd area's first gunfight). The menu track plays on the title and pause overlay.
        audio.setMusicState('off', { fade: 1.5 });
        return;
      }
      if (levelDone) {
        audio.setMusicState('off');
        return;
      }
      if (inLevel && CLIMAX_STEPS.has(mission.stepId)) {
        audio.setMusicState('rimClimax');
        return;
      }
      audio.setMusicState(calm < COMBAT_HOLD_SECONDS ? 'rimFight' : 'rimQuiet');
    },
  };
}
