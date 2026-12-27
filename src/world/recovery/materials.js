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
  make('rivetRed', { ...maps.rivet, color: '#7c2c20', roughness: 0.72, metalness: 0.45, normalScale: v2(1.1), envMapIntensity: 0.85 }, { ...plateWear, key: 'l5-rivet' }); // the same shader as the grey plate
  make('deck', { ...maps.deck, color: '#5e6468', roughness: 0.72, metalness: 0.12, normalScale: v2(0.9), envMapIntensity: 1.0 }, {
    macroScale: 0.21, macroColorAmp: 0.22, macroRoughAmp: 0.22, puddleStrength: 0.92, puddleScale: 0.19, puddleThreshold: 0.5, puddleRoughness: 0.07,
    puddleDarken: 0.42, puddleSheen: [0.05, 0.055, 0.06], wetRipples: 0.004, timeUniform, stains: 0.9, wetness: 0.6, scratches: 0.5, microBump: 0.03,
  });
  // The program's own fittings, sixty years on.
  make('labPanel', { ...maps.labPanel, color: '#7d847a', roughness: 0.86, metalness: 0.12, normalScale: v2(0.9), envMapIntensity: 0.8 }, {
    ...plateWear, grimeHeight: 1.1, edgeWear: 0.5, edgeTint: [0.5, 0.46, 0.4], stains: 0.8, scratches: 0.35,
  });
  const dusted = { key: 'l5-dusted', macroScale: 0.6, macroColorAmp: 0.18, macroRoughAmp: 0.14, upwardTint: [1.9, 1.8, 1.6], upwardStrength: 0.8, stains: 0.5, microBump: 0.02 };
  make('labPaint', { color: '#5f6c62', roughness: 0.62, metalness: 0.25, envMapIntensity: 0.8 }, dusted);
  make('labCream', { color: '#8c8570', roughness: 0.7, metalness: 0.05, envMapIntensity: 0.6 }, dusted);
  make('oldWood', { ...maps.walnut, color: '#6a5a4c', roughness: 0.82, metalness: 0, envMapIntensity: 0.4 }, dusted);
  make('dustSheet', { color: '#7f7a6c', normalMap: shared.paintedPlaster.normalMap, normalScale: v2(0.5), roughness: 1, metalness: 0, side: THREE.DoubleSide }, {
    macroScale: 0.8, macroColorAmp: 0.16, macroRoughAmp: 0.05, grimeHeight: 0.5, grimeStrength: 0.5, grimeTint: [0.5, 0.46, 0.4],
  });
  make('fileBox', { ...maps.fileBox, color: '#b4ae9c', roughness: 0.95, metalness: 0 });
  make('oldLens', { color: '#1c2422', roughness: 0.16, metalness: 0.4, envMapIntensity: 1.6 });
  make('rubber', { color: '#0d0f10', roughness: 0.85, metalness: 0 });
  make('floodGlow', { color: '#ffe6c4', emissive: '#ffab52', emissiveIntensity: 6, roughness: 0.3 });
  make('liftGlow', { color: '#ffe8cc', emissive: '#ffd2a0', emissiveIntensity: 2.6, roughness: 0.4 }); // on its own supply
  make('dust', {
    map: maps.dust, color: '#8d8473', transparent: true, depthWrite: false, roughness: 1, metalness: 0, opacity: 0.7, envMapIntensity: 0.3,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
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
  make('rug', { ...maps.rug, color: '#c0aa98', roughness: 0.96, metalness: 0, normalScale: v2(0.8), envMapIntensity: 0.3 });
  make('spine', { ...maps.spine, color: '#ffffff', roughness: 0.74, metalness: 0.02, envMapIntensity: 0.5 });
  make('wool', { color: '#33424a', roughness: 1, metalness: 0 });
  make('china', { color: '#d8d0bc', roughness: 0.3, metalness: 0, envMapIntensity: 0.9 });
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
    oldBrass: tint(b.own.brass, '#7d6236', { roughness: 0.46, metalness: 0.8 }),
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
      for (const m of [mine.plaster, mine.dustSheet]) if (m.normalMap !== shared.paintedPlaster.normalMap) m.normalMap = shared.paintedPlaster.normalMap;
    },
    dispose() {
      a.dispose();
      b.dispose();
      for (const m of Object.values(mine)) m.dispose();
      maps.dispose();
    },
  };
}
