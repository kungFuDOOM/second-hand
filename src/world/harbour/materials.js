/**
 * Palette for Old Harbour. The surfaces come from the Scrubber Halls factory (same maps, same shader
 * programs, so level 4 adds none for them at boot) with their own colours: wet grey concrete, rust and
 * faded crane paint in 2650; pale quay stone, tarred timber and harbour green ironwork in 2411.
 */
import { createScrubberMaterials } from '../scrubber/materials.js';

export function createHarbourMaterials(shared, timeUniform) {
  const sets = [0, 1, 2].map(() => createScrubberMaterials(shared, timeUniform)); // three sets of colours on the same surfaces
  const [a, b, c] = sets.map((s) => s.own);
  const tint = (mat, color, params = {}) => {
    mat.color.set(color);
    return Object.assign(mat, params);
  };
  const own = {
    // 2650
    wetConcrete: tint(a.wetConcrete, '#8b949a'),
    dockFloor: tint(b.wetConcrete, '#5d655f'),
    grate: tint(a.grate, '#7c868c'),
    rust: tint(a.rust, '#8e5134'),
    craneRust: tint(b.rust, '#a8683a', { metalness: 0.3 }),
    pipePaint: tint(c.rust, '#55707a', { metalness: 0.3 }),
    pipeDark: tint(a.bandSteel, '#3d464c'),
    gunSteel: tint(b.bandSteel, '#5b636a', { metalness: 0.75, roughness: 0.6 }),
    algae: tint(b.moss, '#2b3420', { roughness: 0.62 }),
    signalGlow: tint(a.screenGlow, '#b8f4ff', { emissiveIntensity: 1.5 }),
    lockLamp: tint(b.alarmGlow, '#4a120a', { emissiveIntensity: 1.6 }),
    alarmGlow: a.alarmGlow,
    emberGlow: a.emberGlow,
    aidGreen: a.aidGreen,
    rubber: a.screenDead,
    // 2411
    paleStone: tint(a.ceramic, '#bfb39c', { roughness: 0.5 }),
    creamSteel: tint(a.brushedSteel, '#d6cdb8', { metalness: 0.25, roughness: 0.55 }),
    craneGreen: tint(a.tealTile, '#2f5f4b', { roughness: 0.48 }),
    boatRed: tint(b.tealTile, '#9c3b27', { roughness: 0.5 }),
    hullWhite: tint(b.ceramic, '#d8d2c2', { roughness: 0.42 }),
    brass: a.brass,
    moss: a.moss,
    glassPane: a.glassPane,
    goldGlow: a.goldGlow,
    coilGlow: tint(b.goldGlow, '#2a1608', { emissiveIntensity: 1.3 }),
    railPaint: tint(c.tealTile, '#a3702a', { roughness: 0.6 }),
    railCopper: tint(b.brass, '#c0764a', { roughness: 0.42 }),
  };
  own.signalGlow.emissive.set('#38c8f0');
  return {
    own,
    syncTextures() {
      for (const s of sets) s.syncTextures();
    },
    dispose() {
      for (const s of sets) s.dispose();
    },
  };
}
