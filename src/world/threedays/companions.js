/**
 * The people who have names and go along: an actor out of the cast's pool, a pose when they stand, a walk when they go.
 * They turn toward whoever speaks, they wait for him, and they step round nobody: nobody bumps into them either.
 */
import { createPoser } from '../../cinematics/actorPoses.js';

const WALK_REF = 1.6;
const RUN_REF = 4;
const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

/** `acquire(variant)` and `release(actor)` come from the cast. Poses a stub does not know fall back to standing. */
export function createCompanion({ id, variant, acquire, release, poser = createPoser }) {
  let actor = null;
  let rig = null;
  let clip = '';
  let pose = 'stand';
  let path = [];
  let leg = 0;
  let speed = 0;
  const pos = { x: 0, y: 0, z: 0 };
  let yaw = 0;
  let want = 0;

  const play = (name, timeScale = 1) => {
    if (clip !== name) actor?.play?.(name, { fade: 0.25, timeScale });
    else actor?.setTimeScale?.(timeScale);
    clip = name;
  };
  function dropPose() {
    rig?.release?.();
    rig = null;
  }
  function settle(seconds = 0.5) {
    if (!actor) return;
    if (!rig) {
      actor.play?.('Idle_Gun', { fade: 0, timeScale: 0 });
      actor.update?.(0);
      clip = 'still';
      rig = actor.root ? poser(actor.root) : null;
    }
    if (rig && !rig.set(pose, seconds)) rig.set('standing', seconds);
  }
  const me = {
    id, pos,
    get yaw() {
      return yaw;
    },
    get walking() {
      return leg < path.length;
    },
    get present() {
      return Boolean(actor);
    },
    /** Puts the person somewhere, standing in `pose`. */
    appear(at, nextPose = 'stand') {
      actor ??= acquire(variant) ?? null;
      Object.assign(pos, { x: at.x, y: at.y ?? 0, z: at.z });
      yaw = want = at.yaw ?? yaw;
      path = [];
      leg = 0;
      pose = nextPose;
      if (actor?.root) actor.root.visible = true;
      dropPose();
      settle(0);
      actor?.setPose?.(pos.x, pos.y, pos.z, yaw);
    },
    leave() {
      dropPose();
      if (actor) release(actor);
      actor = null;
      clip = '';
      path = [];
      leg = 0;
    },
    go(points) {
      path = points;
      leg = 0;
    },
    setPose(next) {
      if (pose === next) return;
      pose = next;
      if (!me.walking) settle(0.8);
    },
    face(x, z) {
      if (!me.walking) want = Math.atan2(x - pos.x, z - pos.z);
    },
    /** `pace` metres a second, 0 to wait. `eyes`: where to look, or null. */
    tick(dt, pace = 0, eyes = null) {
      if (!(dt > 0)) return;
      const to = me.walking ? pace : 0;
      speed += Math.sign(to - speed) * Math.min(Math.abs(to - speed), dt * 4);
      let left = speed * dt;
      while (left > 0 && me.walking) {
        const b = path[leg];
        const [dx, dz] = [b.x - pos.x, b.z - pos.z];
        const far = Math.hypot(dx, dz);
        if (far > 0.02) want = Math.atan2(dx, dz);
        if (far <= left) {
          Object.assign(pos, { x: b.x, z: b.z });
          left -= far;
          leg += 1;
        } else {
          pos.x += (dx / far) * left;
          pos.z += (dz / far) * left;
          left = 0;
        }
      }
      if (speed > 0.15) {
        if (rig) dropPose();
        if (speed > 2.7) play('Run', Math.min(1.3, speed / RUN_REF));
        else play('Walk', Math.max(0.5, speed / WALK_REF));
      } else if (!rig) {
        settle(0.5);
      }
      yaw += wrap(want - yaw) * Math.min(1, dt * (speed > 0.15 ? 7 : 4));
      actor?.setPose?.(pos.x, pos.y, pos.z, yaw);
      actor?.update?.(dt);
      rig?.look?.(eyes ? [eyes.x, eyes.y, eyes.z] : null);
      rig?.update?.(dt);
    },
  };
  return me;
}
