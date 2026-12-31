/**
 * Wrist tether device. Stub: a hidden group until later work builds the real rig.
 */
import * as THREE from 'three';

export function createTetherRig() {
  const group = new THREE.Group();
  group.name = 'tether-rig';
  group.visible = false;
  return {
    group,
    setVisible(on) {
      group.visible = Boolean(on);
    },
    tick() {},
    dispose() {
      group.removeFromParent();
    },
  };
}
