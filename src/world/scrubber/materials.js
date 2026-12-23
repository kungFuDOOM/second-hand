/**
 * Extra materials for the Scrubber Halls. They borrow level 1's texture sets (same GPU textures, same
 * world space PBR patches from pbrDetail.js) and only change colour, roughness and wear.
 */
import * as THREE from 'three';
import { enhanceWorldPbr } from '../../render/pbrDetail.js';

const v2 = (s) => new THREE.Vector2(s, s);

export function createScrubberMaterials(shared, timeUniform) {
  const own = {};
  /** `from` is the level 1 material whose maps this one shares. */
  function textured(key, from, params, pbr) {
    const src = shared[from];
    const { useMap = true, normal = 1, ...rest } = params;
    const mat = new THREE.MeshStandardMaterial({
      map: useMap ? src.map : null,
      normalMap: src.normalMap,
      normalScale: v2(normal),
      roughnessMap: src.roughnessMap,
      ...rest,
    });
    mat.userData.textureSource = { from: src, useMap };
    if (pbr) enhanceWorldPbr(mat, { key: `l2-${key}`, ...pbr });
    own[key] = mat;
    return mat;
  }
  function plain(key, params) {
    own[key] = new THREE.MeshStandardMaterial(params);
    return own[key];
  }

  // NOW: rust, wet grating, black water.
  textured('rust', 'darkSteel', { color: '#b0673c', normal: 1.5, roughness: 0.82, metalness: 0.42, envMapIntensity: 0.9 }, {
    macroScale: 0.42, macroColorAmp: 0.3, macroRoughAmp: 0.3, grimeHeight: 1.6, grimeStrength: 0.5, grimeTint: [0.3, 0.24, 0.2],
    edgeWear: 0.8, edgeTint: [0.72, 0.66, 0.6], rainStreaks: 0.9, scratches: 0.7, stains: 0.9, microBump: 0.05, rimStrength: 0.24, rimTint: [0.4, 0.22, 0.1],
  });
  textured('grate', 'darkSteel', { color: '#6d7780', normal: 1.3, roughness: 0.52, metalness: 0.7, envMapIntensity: 1.25 }, {
    macroScale: 0.5, macroColorAmp: 0.22, macroRoughAmp: 0.3, edgeWear: 1.0, edgeTint: [0.8, 0.8, 0.78], scratches: 1.0, stains: 0.85, wetness: 0.6,
    puddleStrength: 0.55, puddleScale: 0.3, puddleThreshold: 0.55, puddleRoughness: 0.24, puddleDarken: 0.6, microBump: 0.04, rimStrength: 0.3, rimTint: [0.3, 0.26, 0.2],
  });
  // Drum bands: rougher than the pipes, or their top lip mirrors a lamp as one blown white line.
  textured('bandSteel', 'darkSteel', { color: '#4a535b', normal: 1.0, roughness: 0.8, metalness: 0.55, envMapIntensity: 0.8 }, {
    macroScale: 0.5, macroColorAmp: 0.24, macroRoughAmp: 0.16, edgeWear: 0.5, edgeTint: [0.6, 0.56, 0.5], stains: 0.7, microBump: 0.04,
  });
  textured('wetConcrete', 'nowConcreteDark', { color: '#8d8a84', normal: 1.5, roughness: 0.88, metalness: 0.02, envMapIntensity: 1.25 }, {
    macroScale: 0.17, macroColorAmp: 0.16, macroRoughAmp: 0.2, puddleStrength: 0.9, puddleScale: 0.17, puddleThreshold: 0.54, puddleRoughness: 0.24,
    puddleDarken: 0.5, wetRipples: 0.006, timeUniform, edgeWear: 0.6, edgeTint: [0.66, 0.66, 0.64], microBump: 0.035, stains: 0.8, wetness: 0.6,
  });
  textured('sumpWater', 'nowConcreteDark', { useMap: false, color: '#0b1413', normal: 0.12, roughness: 0.3, metalness: 0.1, envMapIntensity: 1.35 }, {
    macroScale: 0.1, macroColorAmp: 0.2, macroRoughAmp: 0.1, puddleStrength: 1.0, puddleScale: 0.1, puddleThreshold: 0.0, puddleRoughness: 0.1,
    puddleDarken: 0.8, wetRipples: 0.005, timeUniform,
  });

  // THEN: glazed tile, brushed steel, brass, moss.
  textured('ceramic', 'sandstoneTrim', { useMap: false, color: '#cfc8b6', normal: 0.18, roughness: 0.34, metalness: 0.02, envMapIntensity: 0.9 }, {
    macroScale: 0.3, macroColorAmp: 0.04, macroRoughAmp: 0.12, grimeHeight: 0.7, grimeStrength: 0.12, grimeTint: [0.72, 0.74, 0.66],
  });
  textured('tealTile', 'sandstoneTrim', { useMap: false, color: '#2f7a72', normal: 0.2, roughness: 0.28, metalness: 0.04, envMapIntensity: 1.25 }, {
    macroScale: 0.5, macroColorAmp: 0.1, macroRoughAmp: 0.1,
  });
  textured('brushedSteel', 'railSteel', { useMap: false, color: '#b9b4a8', normal: 0.25, roughness: 0.42, metalness: 0.82, envMapIntensity: 0.85 }, {
    macroScale: 0.4, macroColorAmp: 0.05, macroRoughAmp: 0.16,
  });
  textured('brass', 'railSteel', { useMap: false, color: '#e0ad55', normal: 0.3, roughness: 0.3, metalness: 0.92, envMapIntensity: 1.4 }, {
    macroScale: 0.6, macroColorAmp: 0.1, macroRoughAmp: 0.2,
  });
  textured('moss', 'planterSoil', { useMap: false, color: '#4c7029', normal: 0.55, roughness: 0.98, metalness: 0 }, {
    macroScale: 1.1, macroColorAmp: 0.34, macroRoughAmp: 0.05, upwardTint: [1.12, 1.2, 0.8], upwardStrength: 0.4, microBump: 0.09,
  });
  plain('poolWater', { color: '#2b9a92', roughness: 0.06, metalness: 0.05, envMapIntensity: 1.3, emissive: '#0d4a48', emissiveIntensity: 0.55 });
  const glass = { transparent: true, depthWrite: false, metalness: 0.0, envMapIntensity: 1.9 };
  plain('glassFloor', { ...glass, color: '#bfe9e2', roughness: 0.05, opacity: 0.24 });
  plain('glassPane', { ...glass, color: '#d8f2f4', roughness: 0.04, opacity: 0.13, side: THREE.DoubleSide });
  plain('goldGlow', { color: '#ffe3a0', emissive: '#ffb23c', emissiveIntensity: 2.4, roughness: 0.3 });
  // Dark body and modest, saturated heat: anything brighter tone maps to a flat salmon card.
  plain('emberGlow', { color: '#3a140a', emissive: '#ff4a08', emissiveIntensity: 0.62, roughness: 0.55 });
  plain('alarmGlow', { color: '#4a120a', emissive: '#ff2210', emissiveIntensity: 0.25, roughness: 0.4 });
  plain('screenGlow', { color: '#b8fff0', emissive: '#30e0b8', emissiveIntensity: 1.9, roughness: 0.3 });
  plain('screenDead', { color: '#10161a', roughness: 0.18, metalness: 0.3 });
  plain('aidGreen', { color: '#a8ffc0', emissive: '#28e070', emissiveIntensity: 1.6, roughness: 0.4 });

  return {
    own,
    /** The quality switch replaces level 1's textures; follow it (cheap pointer checks). */
    syncTextures() {
      for (const mat of Object.values(own)) {
        const link = mat.userData.textureSource;
        if (!link || mat.normalMap === link.from.normalMap) continue;
        mat.normalMap = link.from.normalMap;
        mat.roughnessMap = link.from.roughnessMap;
        if (link.useMap) mat.map = link.from.map;
      }
    },
    dispose() {
      for (const mat of Object.values(own)) mat.dispose();
    },
  };
}
