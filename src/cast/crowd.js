/**
 * Crowd of people who are never hittable and never in the enemy list. Stub: an empty group.
 */
import * as THREE from 'three';

export function createCrowd({ count = 0, era = 0, places = null, path = null, seed = 1 } = {}) {
  const mesh = new THREE.Group();
  mesh.name = 'crowd';
  mesh.userData = { count, era, places, path, seed };
  return {
    mesh,
    setPlayer() {},
    setLow() {},
    setProgress() {},
    tick() {},
    dispose() {
      mesh.removeFromParent();
    },
  };
}
