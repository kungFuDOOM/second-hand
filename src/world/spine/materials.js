/**
 * Palette for the Spine. The surfaces come from the Scrubber Halls factory (same maps, same shader
 * programs, so level 3 adds none for them at boot) with their own colours: cold blue concrete, painted
 * pipe and dark water in 2650; pale stone, red oxide steel and cream mullions in 2411.
 */
import { createScrubberMaterials } from '../scrubber/materials.js';

export function createSpineMaterials(shared, timeUniform) {
  const a = createScrubberMaterials(shared, timeUniform);
  const b = createScrubberMaterials(shared, timeUniform); // a second set of colours on the same surfaces
  const tint = (mat, color, params = {}) => {
    mat.color.set(color);
    return Object.assign(mat, params);
  };
  const own = {
    // 2650
    wetConcrete: tint(a.own.wetConcrete, '#7e8d98'),
    deepWater: tint(a.own.sumpWater, '#06161d', { envMapIntensity: 1.6 }),
    grate: tint(a.own.grate, '#73828d'),
    rust: tint(a.own.rust, '#94583a'),
    pipePaint: tint(b.own.rust, '#4d7286', { metalness: 0.3 }),
    pipeDark: tint(b.own.bandSteel, '#3b4750'),
    signalGlow: tint(a.own.screenGlow, '#b8f4ff', { emissiveIntensity: 1.5 }),
    screenDead: a.own.screenDead,
    alarmGlow: a.own.alarmGlow,
    emberGlow: a.own.emberGlow,
    aidGreen: a.own.aidGreen,
    // 2411
    paleStone: tint(a.own.ceramic, '#c2b59d'),
    creamSteel: tint(a.own.brushedSteel, '#d9d0bd', { metalness: 0.25, roughness: 0.55 }),
    girder: tint(a.own.tealTile, '#a34a2c', { roughness: 0.52 }),
    hoistPaint: tint(b.own.tealTile, '#d98f1f', { roughness: 0.45 }),
    scaffoldTube: tint(b.own.brushedSteel, '#a7adb0', { metalness: 0.7 }),
    brass: a.own.brass,
    moss: a.own.moss,
    glassFloor: tint(a.own.glassFloor, '#cfe0dc', { opacity: 0.3 }),
    glassPane: a.own.glassPane,
    goldGlow: a.own.goldGlow,
    poolWater: a.own.poolWater,
  };
  own.signalGlow.emissive.set('#38c8f0');
  return {
    own,
    syncTextures() {
      a.syncTextures();
      b.syncTextures();
    },
    dispose() {
      a.dispose();
      b.dispose();
    },
  };
}
