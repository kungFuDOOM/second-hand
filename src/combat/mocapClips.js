// Mocap walk clip for the soldiers, baked from the reference video by tools/mocap/bake_walk.mjs.
// The data is walk_mocap_clip.json next to this file: quaternion/position/scale tracks keyed by
// bone name, already matching the runtime bone names of enemy_soldier.glb.
import * as THREE from 'three';
import clipData from './walk_mocap_clip.json' with { type: 'json' };

export const MOCAP_WALK_NAME = 'Mocap_Walk';

/** Returns a THREE.AnimationClip built from the baked mocap walk data. */
export function createMocapWalkClip(data = clipData) {
  const tracks = data.tracks.map((t) => {
    const times = Float32Array.from(t.times);
    const values = Float32Array.from(t.values);
    if (t.type === 'quaternion') return new THREE.QuaternionKeyframeTrack(t.name, times, values);
    if (t.type === 'vector') return new THREE.VectorKeyframeTrack(t.name, times, values);
    return new THREE.NumberKeyframeTrack(t.name, times, values);
  });
  return new THREE.AnimationClip(MOCAP_WALK_NAME, data.duration, tracks);
}

/** Ground speed (m/s) the baked cycle reads natural at, used to scale playback by movement speed. */
export const MOCAP_WALK_SPEED = 1.5;
