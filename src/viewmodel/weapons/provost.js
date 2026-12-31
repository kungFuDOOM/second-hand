import * as THREE from 'three';

export const PROVOST_MUZZLE = Object.freeze([0, 8.2, 28]);
export const PROVOST_EJECT = Object.freeze([-2.4, 8.6, 10]);

export function createProvost() {
  const group = new THREE.Group();
  group.name = 'vm-provost';
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 8.4, 26),
    new THREE.MeshStandardMaterial({ color: '#3a4148', roughness: 0.42, metalness: 0.55 }),
  );
  body.position.set(0, 6, 12);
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
