/**
 * Palette of level 5. Its own painted surfaces (surfaces.js) carry the big areas; pipes, grating, brass and glows
 * come from the Scrubber Halls factory with other colours, so they share its shader programs.
 */
import * as THREE from 'three';
import { enhanceWorldPbr } from '../../render/pbrDetail.js';
import { createScrubberMaterials } from '../scrubber/materials.js';
import { createRecoverySurfaces } from './surfaces.js';

const v2 = (s) => new THREE.Vector2(s, s);

export function createRecoveryMaterials(shared, timeUniform, rand) {
  const a = createScrubberMaterials(shared, timeUniform);
  const b = createScrubberMaterials(shared, timeUniform);
  const maps = createRecoverySurfaces(rand);
  const mine = {};
  const make = (key, params, pbr) => {
    const mat = new THREE.MeshStandardMaterial(params);
    if (pbr) enhanceWorldPbr(mat, { key: `l5-${key}`, ...pbr });
    mine[key] = mat;
    return mat;
  };
  const tint = (mat, color, params = {}) => {
    mat.color.set(color);
    return Object.assign(mat, params);
  };

  // --- 2650 ---
  const plateWear = {
    macroScale: 0.32, macroColorAmp: 0.2, macroRoughAmp: 0.2, grimeHeight: 1.7, grimeStrength: 0.6, grimeTint: [0.3, 0.27, 0.24],
    edgeWear: 0.9, edgeTint: [0.62, 0.62, 0.6], rainStreaks: 0.75, scratches: 0.6, stains: 0.7, microBump: 0.03,
  };
  make('rivet', { ...maps.rivet, color: '#646c72', roughness: 0.74, metalness: 0.62, normalScale: v2(1.1), envMapIntensity: 0.9 }, plateWear);
  make('rivetRed', { ...maps.rivet, color: '#7c2c20', roughness: 0.72, metalness: 0.45, normalScale: v2(1.1), envMapIntensity: 0.85 }, plateWear);
  make('deck', { ...maps.deck, color: '#5e6468', roughness: 0.72, metalness: 0.12, normalScale: v2(0.9), envMapIntensity: 1.0 }, {
    macroScale: 0.21, macroColorAmp: 0.22, macroRoughAmp: 0.22, puddleStrength: 0.92, puddleScale: 0.19, puddleThreshold: 0.5, puddleRoughness: 0.07,
    puddleDarken: 0.42, puddleSheen: [0.05, 0.055, 0.06], wetRipples: 0.004, timeUniform, stains: 0.9, wetness: 0.6, scratches: 0.5, microBump: 0.03,
  });
  const servers = make('servers', { ...maps.servers, color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 2.6, roughness: 0.5, metalness: 0.4 });
  const pane = { transparent: true, depthWrite: false, roughness: 0.05, side: THREE.DoubleSide };
  make('cellGlass', { ...pane, color: '#5a8c92', metalness: 0.25, opacity: 0.22, envMapIntensity: 1.6 });
  make('beaconRed', { color: '#3a0a06', emissive: '#ff1c0c', emissiveIntensity: 3, roughness: 0.35 });
  make('beaconAmber', { color: '#3a1c06', emissive: '#ff8412', emissiveIntensity: 3, roughness: 0.35 });
  make('lampWell', { color: '#eef6ff', emissive: '#d6ecff', emissiveIntensity: 4.2, roughness: 0.4 });
  make('cellStrip', { color: '#20343a', emissive: '#7fe0ee', emissiveIntensity: 1.5, roughness: 0.4 });
  make('vesselGlow', { color: '#082226', emissive: '#28d8e4', emissiveIntensity: 1.7, roughness: 0.3 });
  make('scanTeal', { color: '#0a2a28', emissive: '#30e8cc', emissiveIntensity: 1.8, roughness: 0.4 });
  make('padding', { color: '#5d5640', roughness: 0.95, metalness: 0 });
  make('stencil', {
    map: maps.stencils, transparent: true, depthWrite: false, roughness: 0.75, metalness: 0, opacity: 0.88, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });

  // --- 2411 ---
  make('terrazzo', { ...maps.terrazzo, color: '#c4b8a6', roughness: 0.72, metalness: 0.02, envMapIntensity: 0.75 }, {
    macroScale: 0.16, macroColorAmp: 0.1, macroRoughAmp: 0.16, scratches: 0.35, stains: 0.25,
  });
  make('walnut', { ...maps.walnut, color: '#a98a72', roughness: 0.46, metalness: 0.02, normalScale: v2(1.0), envMapIntensity: 0.7 }, {
    macroScale: 0.24, macroColorAmp: 0.14, macroRoughAmp: 0.12, grimeHeight: 0.6, grimeStrength: 0.25, grimeTint: [0.6, 0.5, 0.42], microBump: 0.012,
  });
  make('books', { ...maps.books, color: '#c8b8a8', roughness: 0.78, metalness: 0.02, normalScale: v2(1.2), envMapIntensity: 0.5 });
  make('plaster', { color: '#a8936f', normalMap: shared.paintedPlaster.normalMap, normalScale: v2(0.4), roughness: 0.92, metalness: 0 }, {
    macroScale: 0.2, macroColorAmp: 0.1, macroRoughAmp: 0.08, grimeHeight: 1.2, grimeStrength: 0.2, grimeTint: [0.7, 0.62, 0.5], microBump: 0.02,
  });
  make('paper', { color: '#d8c8a4', roughness: 0.9 });
  make('leather', { color: '#3f1d12', roughness: 0.5, metalness: 0.02 });
  make('lampShade', { color: '#123a26', emissive: '#1c7a46', emissiveIntensity: 0.55, roughness: 0.25 });
  make('lampLight', { color: '#ffe6b4', emissive: '#ffb050', emissiveIntensity: 3.2, roughness: 0.4 });

  const own = {
    ...mine,
    // 2650
    concrete: tint(a.own.wetConcrete, '#565c60', { roughness: 0.94 }),
    grate: tint(a.own.grate, '#4c545a'),
    rust: tint(a.own.rust, '#7c4a30'),
    pipePaint: tint(b.own.rust, '#5b6462', { metalness: 0.35 }),
    pipeDark: tint(b.own.bandSteel, '#2b3034'),
    piston: tint(b.own.brushedSteel, '#a6acb0', { metalness: 0.95, roughness: 0.26 }),
    screenGlow: tint(a.own.screenGlow, '#ffd8a0', { emissiveIntensity: 1.7 }),
    screenDead: a.own.screenDead,
    emberGlow: a.own.emberGlow,
    aidGreen: a.own.aidGreen,
    // 2411
    brass: tint(a.own.brass, '#b98a44'),
    creamSteel: tint(a.own.brushedSteel, '#6e5a40', { metalness: 0.5, roughness: 0.5 }), // bronze glazing bars
    clinicTile: tint(a.own.tealTile, '#3d6a5c', { roughness: 0.4 }),
    paleStone: tint(a.own.ceramic, '#a8977a', { roughness: 0.6 }),
    enamel: tint(b.own.ceramic, '#c4bca8', { roughness: 0.42 }),
    moss: a.own.moss,
    glassPane: tint(a.own.glassPane, '#e8d8b8', { opacity: 0.1 }),
    goldGlow: a.own.goldGlow,
  };
  own.screenGlow.emissive.set('#ff9a34');
  return {
    own,
    maps,
    servers,
    syncTextures() {
      a.syncTextures();
      b.syncTextures();
      if (mine.plaster.normalMap !== shared.paintedPlaster.normalMap) mine.plaster.normalMap = shared.paintedPlaster.normalMap;
    },
    dispose() {
      a.dispose();
      b.dispose();
      for (const m of Object.values(mine)) m.dispose();
      maps.dispose();
    },
  };
}
