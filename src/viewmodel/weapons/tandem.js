import * as THREE from 'three';

export const TANDEM_MUZZLE = Object.freeze([0, 9.4, 42]);
export const TANDEM_EJECT = Object.freeze([-2.6, 9.2, 14]);

export function createTandem() {
  const group = new THREE.Group();
  group.name = 'vm-tandem';
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(5.4, 9.2, 40),
    new THREE.MeshStandardMaterial({ color: '#2f3834', roughness: 0.48, metalness: 0.5 }),
  );
  body.position.set(0, 6.4, 18);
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
