/** Palette of level 11: level 6's sheets of 2411, and plaster, planks and cloth in colours of their own. No new downloads. */
import * as THREE from 'three';
import { enhanceWorldPbr } from '../../render/pbrDetail.js';
import { createTransitMaterials } from '../transit/materials.js';

export function createThreedaysMaterials(shared, timeUniform, { low = false } = {}) {
  const base = createTransitMaterials(shared, timeUniform, { low });
  const borrowed = [];
  const borrow = (from, key, color, normal, pbr, { map = true } = {}) => {
    const src = shared[from];
    const mat = new THREE.MeshStandardMaterial({ color, map: map ? src.map : null, normalMap: src.normalMap, normalScale: new THREE.Vector2(normal, normal), roughnessMap: src.roughnessMap, roughness: 0.95, metalness: 0 });
    enhanceWorldPbr(mat, { key, ...pbr });
    borrowed.push([mat, src, map]);
    return mat;
  };
  const PLASTER = { macroScale: 0.2, macroColorAmp: 0.16, macroRoughAmp: 0.1, grimeHeight: 1.1, grimeStrength: 0.35, stains: 0.35 };
  const PLANKS = { macroScale: 0.5, macroColorAmp: 0.2, macroRoughAmp: 0.12 };
  const GRASS = { macroScale: 0.16, macroColorAmp: 0.34, macroRoughAmp: 0.2, puddleStrength: 0.3, puddleScale: 0.2, puddleThreshold: 0.66, puddleRoughness: 0.2 };
  const flat = (color, roughness = 0.92, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const cloth = (color) => flat(color, 0.95, { side: THREE.DoubleSide });
  const mine = {
    lawn: borrow('paintedPlaster', 'l11-lawn', '#5d7234', 1.9, GRASS, { map: false }),
    path: borrow('paintedPlaster', 'l11-lawn', '#8e7c5f', 1.5, GRASS, { map: false }),
    stucco: borrow('paintedPlaster', 'l11-plaster', '#d8c49c', 1.1, PLASTER),
    stuccoRose: borrow('paintedPlaster', 'l11-plaster', '#c7937a', 1.1, PLASTER),
    stuccoBlue: borrow('paintedPlaster', 'l11-plaster', '#9aaeb2', 1.1, PLASTER),
    stuccoWhite: borrow('paintedPlaster', 'l11-plaster', '#dcd8cb', 1.1, PLASTER),
    deckStone: borrow('paintedPlaster', 'l11-plaster', '#77736a', 1.1, PLASTER),
    timber: borrow('warmWood', 'l11-planks', '#a5886b', 1.2, PLANKS),
    timberDark: borrow('warmWood', 'l11-planks', '#5e4a3a', 1.2, PLANKS),
    canvasRed: cloth('#a83826'),
    canvasCream: cloth('#ded0ab'),
    canvasBlue: cloth('#3d5f7c'),
    linen: cloth('#e6e2d6'),
    blanket: cloth('#6f7478'),
    blanketRust: cloth('#84533c'),
    enamelTin: flat('#d9dcd8', 0.35, { metalness: 0.2 }),
    drumSteel: flat('#6a655c', 0.72, { metalness: 0.35 }),
    paperWhite: flat('#e9e3d2', 0.9),
    lampOn: flat('#fff0cc', 0.4, { emissive: '#ffbe66', emissiveIntensity: 0.25 }),
  };
  return {
    own: { ...base.own, ...mine },
    lampOn: mine.lampOn,
    syncTextures() {
      base.syncTextures();
      for (const [mat, src, map] of borrowed) {
        if (mat.normalMap === src.normalMap) continue;
        Object.assign(mat, { map: map ? src.map : null, normalMap: src.normalMap, roughnessMap: src.roughnessMap });
      }
    },
    dispose() {
      base.dispose();
      for (const mat of Object.values(mine)) mat.dispose();
    },
  };
}
