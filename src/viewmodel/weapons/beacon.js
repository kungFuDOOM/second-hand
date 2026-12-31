import * as THREE from 'three';

export const BEACON_MUZZLE = Object.freeze([0, 8.8, 32]);
export const BEACON_EJECT = Object.freeze([-2.2, 8.4, 12]);

export function createBeacon() {
  const group = new THREE.Group();
  group.name = 'vm-beacon';
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 8.8, 30),
    new THREE.MeshStandardMaterial({ color: '#2c3a44', roughness: 0.4, metalness: 0.58 }),
  );
  body.position.set(0, 6.2, 14);
  group.add(body);
  group.visible = false;
  return {
    group,
    setVisible(on) {
      group.visible = Boolean(on);
    },
    fire() {},
    reset() {},
    dispose() {
      body.geometry.dispose();
      body.material.dispose();
    },
  };
}
