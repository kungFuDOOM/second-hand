/**
 * Palette of level 6. Concrete, slab, plate and hazard paint are level 4's baked sheets with colours of their own;
 * the setts and girders of 2411 are baked in surfaces.js. Same key and options in the PBR patch, same program.
 */
import * as THREE from 'three';
import { enhanceWorldPbr } from '../../render/pbrDetail.js';
import { createHarbourMaterials } from '../harbour/materials.js';
import { createTransitSurfaces } from './surfaces.js';

export function createTransitMaterials(shared, timeUniform, { low = false } = {}) {
  const harbour = createHarbourMaterials(shared, timeUniform, { low });
  const sheets = createTransitSurfaces({ low });
  const mine = {};
  const h = harbour.own;
  const tint = (mat, color, params = {}) => {
    mat.color.set(color);
    return Object.assign(mat, params);
  };
  const glow = (key, color, emissive, emissiveIntensity, roughness = 0.35) => (mine[key] = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity, roughness }));
  const sheet = (key, set, color, normal, params, pbr) => {
    const s = sheets[set];
    const mat = new THREE.MeshStandardMaterial({
      color, map: s.map, normalMap: s.normal, normalScale: new THREE.Vector2(normal, normal), roughnessMap: s.orm, metalnessMap: s.orm, roughness: 1, metalness: 1, ...params,
    });
    enhanceWorldPbr(mat, { key: `l6-${set}`, ...pbr });
    return (mine[key] = mat);
  };

  // --- 2650 ---
  glow('coldTube', '#e6f4ff', '#bfe2ff', 5.2);
  glow('sodiumLamp', '#ffdcae', '#ff8a2a', 5.6);
  glow('beaconRed', '#3a0a06', '#ff1c0c', 3.4);
  glow('beaconIdle', '#200806', '#ff1c0c', 0.35);
  glow('warnLive', '#401004', '#ff4a10', 1); // the hazard ahead: driven by setDrive
  glow('warnIdle', '#241006', '#ff4a10', 0.28);
  glow('wellGlow', '#dcecff', '#a9cdf2', 2.3);
  glow('warmHall', '#ffe2b4', '#ffb868', 2.6);
  glow('deepLight', '#ffd8a0', '#ffa24a', 1.6);
  mine.blastGlass = new THREE.MeshStandardMaterial({ color: '#7fb4bc', roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.2, depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide });

  // --- 2411 ---
  const SETTS = {
    macroScale: 0.14, macroColorAmp: 0.18, macroRoughAmp: 0.18, puddleStrength: 0.5, puddleScale: 0.12, puddleThreshold: 0.62, puddleRoughness: 0.16, puddleDarken: 0.6,
    puddleSheen: [0.3, 0.24, 0.17], stains: 0.4,
  };
  const IRON = { macroScale: 0.24, macroColorAmp: 0.14, macroRoughAmp: 0.14, edgeWear: 0.4, edgeTint: [0.62, 0.56, 0.48], rainStreaks: 0.4, stains: 0.4 };
  sheet('setts', 'setts', '#c9bba6', 1.1, { envMapIntensity: 0.8 }, SETTS);
  sheet('girderGreen', 'girder', '#4f7d68', 1.0, { envMapIntensity: 0.8 }, IRON);
  sheet('girderDark', 'girder', '#4a4f4f', 1.0, { envMapIntensity: 0.8 }, IRON);
  sheet('girderRed', 'girder', '#a5503a', 1.0, { envMapIntensity: 0.8 }, IRON);
  glow('windowLit', '#ffdf9e', '#ffb35a', 1.5, 0.4);
  glow('lanternGlow', '#fff0cc', '#ffbe66', 3.0);
  glow('headGlow', '#fff4da', '#ffe2ac', 6.0);
  glow('tailGlow', '#5a0c06', '#ff2a12', 2.4);
  glow('signalLive', '#4a0c06', '#ff2a10', 1);
  glow('signalIdle', '#2c0a06', '#ff2a10', 0.3);
  const plain = (key, color, roughness, metalness = 0) => (mine[key] = new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  plain('slate', '#4b4a50', 0.78);
  plain('roofTile', '#96523a', 0.86);
  plain('stucco', '#cbb48e', 0.92);
  plain('stuccoRose', '#b98a70', 0.92);
  plain('stuccoBlue', '#8a9a9c', 0.9);
  plain('darkGlass', '#2a3236', 0.12, 0.4);
  plain('leafGold', '#c08a2c', 0.95);
  plain('leafRust', '#a5522a', 0.95);
  plain('leafOlive', '#77762e', 0.95);
  plain('wireDark', '#17191b', 0.7, 0.3);
  plain('coat', '#5c3a36', 0.95);

  const own = {
    ...h, ...mine,
    spineDeck: tint(h.wetConcrete, '#7f8588'), // the guideway slab, with standing water
    spineWall: tint(h.nowConcrete, '#7c8286'),
    spineDark: tint(h.nowConcreteDark, '#5a5f63'),
    ribSteel: tint(h.authoritySteel, '#59636b'),
    shutterRed: tint(h.craneRust, '#a5301f'),
    trayPaint: tint(h.pipePaint, '#6b7a78'),
    ivory: tint(h.hullWhite, '#d9cdb0'),
    tramGreen: tint(h.craneGreen, '#24553f'),
    tramMaroon: tint(h.boatRed, '#8a2a20'),
  };
  return {
    own,
    syncTextures: () => harbour.syncTextures(),
    dispose() {
      harbour.dispose();
      for (const m of Object.values(mine)) m.dispose();
      sheets.dispose();
    },
  };
}
