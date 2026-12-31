/**
 * Ghost of the other era. Stub: an empty group that later work fills in.
 */
import * as THREE from 'three';

export function createEraGhost({ scene } = {}) {
  const group = new THREE.Group();
  group.name = 'era-ghost';
  group.visible = false;
  scene?.add(group);
  return {
    group,
    tick() {},
    setWarmupVisible(visible) {
      group.visible = Boolean(visible);
    },
    setTimeline() {},
    dispose() {
      scene?.remove(group);
    },
  };
}
