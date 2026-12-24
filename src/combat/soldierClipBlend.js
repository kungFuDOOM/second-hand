/**
 * Crossfades between the clips of one soldier. Weights always add up to one and carry over from
 * whatever is on screen, so interrupting a fade never snaps the pose. Gait clips stay in step with
 * each other: they share a stride phase measured from the left foot's stance.
 */

/** Where in each gait clip (0..1) the left foot is at mid stance, measured on enemy_soldier.glb. */
export const LEFT_STANCE = Object.freeze({
  Walk: 0.23,
  Walk_Aim: 0.23,
  Run: 0.57,
  Run_Shoot: 0.57,
  Run_Right: 0.57,
  Run_Left: 0.08,
  Run_Back: 0.46,
});

const frac = (v) => v - Math.floor(v);

/** Time in clip `to` that shows the same point of the stride as `time` in clip `from`. */
export function matchStride(from, time, fromDuration, to, toDuration) {
  return frac(time / fromDuration - LEFT_STANCE[from] + LEFT_STANCE[to]) * toDuration;
}

export function createClipBlender(actions) {
  const names = Object.keys(actions);
  const weights = Object.fromEntries(names.map((n) => [n, 0]));
  let current = '';
  let fadeTime = 0;
  let rate = 1;

  const duration = (n) => actions[n].getClip().duration;

  function apply() {
    for (const n of names) if (weights[n] > 0) actions[n].setEffectiveWeight(weights[n]);
  }

  function play(name, fade, { restart = false, timeScale = 1 } = {}) {
    const next = actions[name];
    if (!next) return;
    rate = timeScale;
    if (current === name) {
      if (restart) next.reset().play();
      next.setEffectiveTimeScale(timeScale);
      return;
    }
    if (restart || weights[name] < 0.02 || !(name in LEFT_STANCE)) next.reset();
    next.setEffectiveTimeScale(timeScale);
    next.play();
    if (current in LEFT_STANCE && name in LEFT_STANCE) {
      next.time = matchStride(current, actions[current].time, duration(current), name, duration(name));
    }
    const first = current === '';
    current = name;
    fadeTime = first ? 0 : fade;
    if (fadeTime <= 0) {
      for (const n of names) {
        if (n !== name && weights[n] > 0) actions[n].stop();
        weights[n] = n === name ? 1 : 0;
      }
    }
    apply();
  }

  /** Advances the fade. Call before mixer.update(). */
  function update(step) {
    if (!current) return;
    const before = weights[current];
    if (before < 1) {
      const now = fadeTime > 0 ? Math.min(1, before + step / fadeTime) : 1;
      const keep = before < 1 ? (1 - now) / (1 - before) : 0;
      for (const n of names) {
        if (n === current || weights[n] === 0) continue;
        weights[n] *= keep;
        if (weights[n] < 1e-3 || now >= 1) {
          weights[n] = 0;
          actions[n].stop();
        }
      }
      let others = 0;
      for (const n of names) if (n !== current) others += weights[n];
      weights[current] = 1 - others;
    }
    if (current in LEFT_STANCE) {
      for (const n of names) {
        if (n !== current && weights[n] > 0 && n in LEFT_STANCE) {
          actions[n].setEffectiveTimeScale((rate * duration(n)) / duration(current));
        }
      }
    }
    apply();
  }

  function reset() {
    current = '';
    for (const n of names) weights[n] = 0;
  }

  return {
    play,
    update,
    reset,
    weights,
    get name() {
      return current;
    },
    get action() {
      return current ? actions[current] : null;
    },
  };
}
