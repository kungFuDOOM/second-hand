import * as THREE from 'three';

export const PALISADE_MUZZLE = Object.freeze([0, 10, 48]);
export const PALISADE_EJECT = Object.freeze([-3, 9.6, 16]);

export function createPalisade() {
  const group = new THREE.Group();
  group.name = 'vm-palisade';
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 10.4, 46),
    new THREE.MeshStandardMaterial({ color: '#3d3830', roughness: 0.5, metalness: 0.48 }),
  );
  body.position.set(0, 6.8, 20);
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
