/**
 * Picks the gameplay music bed: explore, combat while troopers are on the player, off on death.
 * Cutscenes set their own music (director.js), and title or pause leave it as it is.
 */

const COMBAT_RANGE = 35; // metres
const COMBAT_HOLD_SECONDS = 6;
const POLL_SECONDS = 0.25;

export function createMusicDirector({ audio, player, getEnemies, getTimeline, isCinematic, isLive }) {
  let calm = COMBAT_HOLD_SECONDS;
  let sincePoll = POLL_SECONDS;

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
    tick(dt) {
      if (isCinematic() || !isLive()) return;
      if (player.dead) {
        calm = COMBAT_HOLD_SECONDS;
        audio.setMusicState('off');
        return;
      }
      sincePoll += dt;
      calm += dt;
      if (sincePoll >= POLL_SECONDS) {
        sincePoll = 0;
        if (hasAggro()) calm = 0;
      }
      audio.setMusicState(calm < COMBAT_HOLD_SECONDS ? 'combat' : 'explore');
    },
  };
}
