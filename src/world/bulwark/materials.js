/**
 * Palette of level 7: level 6's sheets with colours of their own, and four materials nobody had yet (sealant, the live
 * joints, the core, the hot edge of burnt foam). Same key and options in the PBR patch, same program.
 */
import * as THREE from 'three';
import { createTransitMaterials } from '../transit/materials.js';

export function createBulwarkMaterials(shared, timeUniform, { low = false } = {}) {
  const base = createTransitMaterials(shared, timeUniform, { low });
  const m = base.own;
  const tint = (mat, color, params = {}) => {
    mat.color.set(color);
    return Object.assign(mat, params);
  };
  const mine = {
    foam: new THREE.MeshStandardMaterial({ color: '#cdbf95', roughness: 0.82, metalness: 0, envMapIntensity: 0.5 }),
    jointGlow: new THREE.MeshStandardMaterial({ color: '#4a1804', emissive: '#ff6a14', emissiveIntensity: 5, roughness: 0.4 }),
    coreGlow: new THREE.MeshStandardMaterial({ color: '#4a2408', emissive: '#ff8a2a', emissiveIntensity: 3, roughness: 0.3 }),
    tankGlow: new THREE.MeshStandardMaterial({ color: '#d8c48a', emissive: '#e8b860', emissiveIntensity: 0.9, roughness: 0.25 }),
    canvasRed: new THREE.MeshStandardMaterial({ color: '#a83826', roughness: 0.92, side: THREE.DoubleSide }),
    canvasCream: new THREE.MeshStandardMaterial({ color: '#d9c79c', roughness: 0.92, side: THREE.DoubleSide }),
    canvasBlue: new THREE.MeshStandardMaterial({ color: '#3d5f7c', roughness: 0.92, side: THREE.DoubleSide }),
    timber: new THREE.MeshStandardMaterial({ color: '#7a5638', roughness: 0.86 }),
    timberDark: new THREE.MeshStandardMaterial({ color: '#4b3525', roughness: 0.88 }),
    cloth: new THREE.MeshStandardMaterial({ color: '#8c4f3a', roughness: 0.95, side: THREE.DoubleSide }),
    soil: new THREE.MeshStandardMaterial({ color: '#2b241d', roughness: 1 }),
  };
  const own = {
    ...m,
    ...mine,
    hullPlate: tint(m.girderRed, '#a9ada6', { envMapIntensity: 1.3 }), // the Bulwark's armour, riveted
    hullDark: tint(m.girderDark, '#50575a', { envMapIntensity: 1.2 }),
    legSteel: tint(m.frameSteel, '#79838a'),
    hazardOrange: tint(m.craneRust, '#e0591c'), // shutterRed and craneRust are the same sheet: this level has no use for the red
    commons: tint(m.spineDeck, '#8d9292'),
    blockWall: tint(m.spineWall, '#878b8c'),
    blockDark: tint(m.spineDark, '#61666a'),
  };
  return {
    own,
    syncTextures: () => base.syncTextures(),
    dispose() {
      base.dispose();
      for (const mat of Object.values(mine)) mat.dispose();
    },
  };
}
