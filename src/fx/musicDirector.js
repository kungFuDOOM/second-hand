/**
 * Picks the music: the Outer Rim track on the menu and in level 1, the cutscene score during scenes.
 * Cutscenes set their own music (director.js), and title or pause leave it as it is.
 *
 * Level 1: silent from the start until the first ASF contact in the ration line atrium (the 2nd area,
 * step 'ration_contact'), then quiet and dull between fights, full and bright in fights, and a
 * crescendo for the final market fight (wave 2).
 */

const COMBAT_RANGE = 35; // metres
const COMBAT_HOLD_SECONDS = 6;
const POLL_SECONDS = 0.25;
const LEVEL_MUSIC_FROM_STEP = 1; // 'ration_contact'
const CLIMAX_FROM_STEP = 7; // 'market_wave2'
const LEVEL_END_STEP = 10; // 'scrubber_entrance': level 1 done

export function createMusicDirector({ audio, player, getEnemies, getTimeline, getMission, isCinematic, isLive, isMenu }) {
  let calm = COMBAT_HOLD_SECONDS;
  let sincePoll = POLL_SECONDS;
  let menuStarted = false;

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
      const step = inLevel ? mission.stepIndex : LEVEL_MUSIC_FROM_STEP;
      if (inLevel && (step < LEVEL_MUSIC_FROM_STEP || step >= LEVEL_END_STEP)) {
        audio.setMusicState('off');
        return;
      }
      sincePoll += dt;
      calm += dt;
      if (sincePoll >= POLL_SECONDS) {
        sincePoll = 0;
        if (hasAggro()) calm = 0;
      }
      if (inLevel && step >= CLIMAX_FROM_STEP) {
        audio.setMusicState('rimClimax');
        return;
      }
      audio.setMusicState(calm < COMBAT_HOLD_SECONDS ? 'rimFight' : 'rimQuiet');
    },
  };
}
