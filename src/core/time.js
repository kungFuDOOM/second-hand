import { clamp, lerp } from './math.js';

/**
 * Shift hitstop and world time-slow tuning (U13).
 * Applied strictly to world simulation (enemies, targets, tracers, particles,
 * world audio bus, and non-reload animation freeze), never to player movement,
 * look, input buffering, camera rendering, or shift surge VFX.
 */
export const TIME_TUNING = Object.freeze({
  hitstopFrames: 3, // ~50 ms freeze at 60 fps
  slowMinScale: 0.35, // 0.35x world time slow immediately after hitstop
  slowDurationSeconds: 0.3, // ramps 0.35 -> 1.0 over 0.3 s (total ~0.35 s < 0.4 s)
  impactScale: 0.08, // world speed during a kill hit stop
  impactMaxSeconds: 0.09, // kills in quick succession never add up to more than this
});

/**
 * Single global time-scale controller read by world systems and exposed via
 * `window.__sh.timeScale`. Zero per-frame allocations.
 */
export function createTimeController() {
  let phase = 'normal'; // 'normal' | 'hitstop' | 'slow'
  let scale = 1.0;
  let hitstopFramesLeft = 0;
  let slowElapsed = 0;
  let impactLeft = 0; // seconds of kill hit stop still to run

  /**
   * Kill hit stop: the world (never the player, the audio pitch or the shift envelope) all but holds for a
   * few hundredths of a second. It creeps instead of stopping, so nothing that waits on a frame is lost.
   */
  function hitStop(seconds) {
    if (seconds > 0) impactLeft = Math.min(TIME_TUNING.impactMaxSeconds, Math.max(impactLeft, seconds));
  }

  function triggerShiftSurge() {
    phase = 'hitstop';
    hitstopFramesLeft = TIME_TUNING.hitstopFrames;
    slowElapsed = 0;
    scale = 0.0;
  }

  /**
   * Advances hitstop and time-slow envelopes using REAL (unscaled) frame dt.
   * Called at the end of each frame after world systems have read `scale`,
   * guaranteeing all 3 hitstop frames run with `worldDt === 0`.
   */
  function advance(realDt) {
    if (impactLeft > 0 && realDt > 0) impactLeft = Math.max(0, impactLeft - realDt);
    if (phase === 'hitstop') {
      hitstopFramesLeft -= 1;
      if (hitstopFramesLeft <= 0) {
        hitstopFramesLeft = 0;
        phase = 'slow';
        slowElapsed = 0;
        scale = TIME_TUNING.slowMinScale;
      } else {
        scale = 0.0;
      }
      return scale;
    }

    if (phase === 'slow') {
      if (realDt > 0) {
        slowElapsed += realDt;
        const p = clamp(slowElapsed / TIME_TUNING.slowDurationSeconds, 0, 1);
        // Quadratic ease-in holds weight briefly near 0.35x then snaps cleanly back to 1.0.
        scale = lerp(TIME_TUNING.slowMinScale, 1.0, p * p);
        if (slowElapsed >= TIME_TUNING.slowDurationSeconds) {
          phase = 'normal';
          slowElapsed = 0;
          scale = 1.0;
        }
      }
      return scale;
    }

    scale = 1.0;
    return scale;
  }

  function reset() {
    phase = 'normal';
    hitstopFramesLeft = 0;
    slowElapsed = 0;
    scale = 1.0;
    impactLeft = 0;
  }

  function getState() {
    return {
      timeScale: Number(scale.toFixed(4)),
      phase,
      hitstopFramesLeft,
      slowElapsed: Number(slowElapsed.toFixed(4)),
      impactLeft: Number(impactLeft.toFixed(4)),
    };
  }

  return {
    tuning: TIME_TUNING,
    get scale() {
      return scale;
    },
    get phase() {
      return phase;
    },
    get isHitstop() {
      return phase === 'hitstop';
    },
    get isSlow() {
      return phase === 'slow';
    },
    scaleDt(realDt) {
      return realDt * scale * (impactLeft > 0 ? TIME_TUNING.impactScale : 1);
    },
    triggerShiftSurge,
    hitStop,
    advance,
    reset,
    getState,
  };
}
