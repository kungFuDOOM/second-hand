/**
 * Palette for Old Harbour. 2650's big surfaces (concrete, slab, plate, corrugated iron, hazard paint,
 * sacking) are the level's own procedural PBR sheets from surfaces.js. The small stuff, and 2411's pale quay
 * stone, tarred timber and harbour green ironwork, come from the Scrubber Halls factory with new colours.
 */
import * as THREE from 'three';
import { enhanceWorldPbr } from '../../render/pbrDetail.js';
import { createScrubberMaterials } from '../scrubber/materials.js';
import { createHarbourSurfaces } from './surfaces.js';

export function createHarbourMaterials(shared, timeUniform, { low = false } = {}) {
  const sets = [0, 1, 2].map(() => createScrubberMaterials(shared, timeUniform)); // three sets of colours on the same surfaces
  const [a, b, c] = sets.map((s) => s.own);
  const tint = (mat, color, params = {}) => {
    mat.color.set(color);
    return Object.assign(mat, params);
  };

  const surfaces = createHarbourSurfaces({ low });
  /** A material on one of the baked sheets. `key` names its shader: same key, same options, same program. */
  const baked = (key, sheet, color, { normal = 1, ...params }, pbr) => {
    const s = surfaces[sheet];
    const mat = new THREE.MeshStandardMaterial({
      color, map: s.map, normalMap: s.normal, normalScale: new THREE.Vector2(normal, normal), roughnessMap: s.orm, metalnessMap: s.orm,
      roughness: 1, metalness: 1, ...params,
    });
    enhanceWorldPbr(mat, { key: `l4-${key}`, ...pbr });
    return mat;
  };
  const WALL = { macroScale: 0.13, macroColorAmp: 0.16, macroRoughAmp: 0.14, edgeWear: 0.5, edgeTint: [0.5, 0.5, 0.48], microBump: 0.03, stains: 0.55, wetness: 0.85 };
  const SLAB = {
    macroScale: 0.12, macroColorAmp: 0.16, macroRoughAmp: 0.16, puddleStrength: 1.0, puddleScale: 0.19, puddleThreshold: 0.49, puddleRoughness: 0.07,
    puddleDarken: 0.36, puddleSheen: [0.045, 0.065, 0.085], wetRipples: 0.012, timeUniform, microBump: 0.03, stains: 0.7, wetness: 0.95,
  };
  const PLATE = { macroScale: 0.3, macroColorAmp: 0.16, macroRoughAmp: 0.14, edgeWear: 0.9, edgeTint: [0.62, 0.62, 0.6], scratches: 0.7, microBump: 0.02, stains: 0.5, wetness: 0.7 };
  const plate = (color, params = {}) => baked('plate', 'plate', color, { normal: 1.1, envMapIntensity: 1.5, ...params }, PLATE);
  const wall = (color) => baked('wall', 'wall', color, { normal: 1.15, envMapIntensity: 1.0 }, WALL);
  const slab = (color) => baked('slab', 'floor', color, { normal: 1.0, envMapIntensity: 1.5 }, SLAB);

  const own = {
    // 2650
    nowConcrete: wall('#a9a9a4'),
    nowConcreteDark: wall('#7f8180'),
    wetConcrete: slab('#a2a4a3'),
    dockFloor: slab('#8b8f8a'),
    authoritySteel: plate('#6f7a82'),
    craneRust: plate('#a2714c'),
    pipePaint: plate('#5d7a80'),
    frameSteel: plate('#59626a'),
    corrugated: baked('corrugated', 'corrugated', '#a7aeb2', { normal: 1.2, envMapIntensity: 1.3 }, PLATE),
    safetyYellow: baked('plate', 'hazard', '#d8d4cc', { normal: 0.8, envMapIntensity: 1.0 }, PLATE),
    sacking: baked('wall', 'sacking', '#8f8a78', { normal: 1.4, envMapIntensity: 0.6 }, WALL),
    chrome: new THREE.MeshStandardMaterial({ color: '#b9c0c4', roughness: 0.16, metalness: 1, envMapIntensity: 2.2 }),
    beaconRed: new THREE.MeshStandardMaterial({ color: '#3a0a06', emissive: '#ff2410', emissiveIntensity: 1, roughness: 0.25 }),
    floodGlow: new THREE.MeshStandardMaterial({ color: '#ffe2b8', emissive: '#ff9a3c', emissiveIntensity: 7, roughness: 0.3 }),
    grate: tint(a.grate, '#7c868c'),
    rust: tint(a.rust, '#8e5134'),
    pipeDark: tint(a.bandSteel, '#3d464c'),
    gunSteel: tint(b.bandSteel, '#5b636a', { metalness: 0.75, roughness: 0.6 }),
    algae: tint(b.moss, '#232b1a', { roughness: 0.42 }),
    signalGlow: tint(a.screenGlow, '#b8f4ff', { emissiveIntensity: 1.5 }),
    lockLamp: tint(b.alarmGlow, '#4a120a', { emissiveIntensity: 1.6 }),
    alarmGlow: a.alarmGlow,
    emberGlow: a.emberGlow,
    aidGreen: a.aidGreen,
    rubber: a.screenDead,
    // 2411
    paleStone: tint(a.ceramic, '#b3a68c', { roughness: 0.5 }),
    creamSteel: tint(a.brushedSteel, '#d6cdb8', { metalness: 0.25, roughness: 0.55 }),
    craneGreen: tint(a.tealTile, '#2f5f4b', { roughness: 0.48 }),
    boatRed: tint(b.tealTile, '#9c3b27', { roughness: 0.5 }),
    hullWhite: tint(b.ceramic, '#cfc8b6', { roughness: 0.42 }),
    brass: a.brass,
    moss: a.moss,
    glassPane: a.glassPane,
    goldGlow: a.goldGlow,
    // The rifle in its case.
    coilGlow: tint(b.goldGlow, '#04141c', { emissiveIntensity: 1.3 }),
    railTitan: tint(b.brushedSteel, '#9aa1a6', { roughness: 0.36, metalness: 0.95 }),
  };
  own.signalGlow.emissive.set('#38c8f0');
  own.coilGlow.emissive.set('#46d4ff');
  const made = ['nowConcrete', 'nowConcreteDark', 'wetConcrete', 'dockFloor', 'authoritySteel', 'craneRust', 'pipePaint', 'frameSteel', 'corrugated', 'safetyYellow', 'sacking', 'chrome', 'beaconRed', 'floodGlow'];
  return {
    own,
    syncTextures() {
      for (const s of sets) s.syncTextures();
    },
    dispose() {
      for (const s of sets) s.dispose();
      for (const key of made) own[key].dispose();
      surfaces.dispose();
    },
  };
}
