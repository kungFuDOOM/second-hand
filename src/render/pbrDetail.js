import * as THREE from 'three';

/**
 * Lightweight world-space PBR shader extensions and procedural micro-surface textures.
 * All shader patches use deterministic `customProgramCacheKey` values and zero extra
 * texture lookups so performance stays smooth on phones and desktop while eliminating
 * tiled repetition and flat surfaces.
 */

const sharedPbrHigh = { value: 1.0 };

export function setWorldPbrQuality(isHigh) {
  sharedPbrHigh.value = isHigh ? 1.0 : 0.0;
}

const SHARED_GLSL_HELPERS = /* glsl */ `
float shHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float shValueNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = shHash21(i);
  float b = shHash21(i + vec2(1.0, 0.0));
  float c = shHash21(i + vec2(0.0, 1.0));
  float d = shHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float shMacroNoise(vec2 p) {
  return shValueNoise2D(p) * 0.65 + shValueNoise2D(p * 2.17 + vec2(13.7, 7.3)) * 0.35;
}

// Smooth 2-layer animated raindrop ring height for wet asphalt & puddles (High only).
float shRainRipples(vec2 wp, float t) {
  float acc = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float scale = layer == 0 ? 1.35 : 2.15;
    vec2 p = wp * scale + vec2(float(layer) * 19.3, float(layer) * -11.7);
    vec2 cell = floor(p);
    vec2 f = fract(p);
    float rnd = shHash21(cell);
    float phase = fract(t * (0.80 + rnd * 0.45) + rnd * 6.2831);
    vec2 center = vec2(shHash21(cell + 1.3), shHash21(cell + 7.9)) * 0.52 + 0.24;
    float d = length(f - center);
    float ring = sin((d - phase * 0.46) * 22.0) * exp(-abs(d - phase * 0.46) * 11.0);
    float fade = (1.0 - phase) * smoothstep(0.0, 0.09, phase);
    acc += ring * fade * 0.5;
  }
  return acc;
}
`;

/**
 * Enhances a MeshStandardMaterial in-place with world-space macro breakup,
 * height-based ground-contact grime/AO, and High-only PBR detail:
 * - Procedural face-aligned micro-normal grain (zero diagonal wall striping)
 * - Curvature-based metallic/concrete edge wear & chipped paint
 * - Vertical rainwater streak staining on NOW facades
 * - Smooth analytic raindrop ripples & grazing wet Fresnel reflection sheen on puddles
 * - Subtle architectural grazing rim catch-light
 */
export function enhanceWorldPbr(
  material,
  {
    key = 'world-pbr',
    macroScale = 0.22,
    macroColorAmp = 0.08,
    macroRoughAmp = 0.12,
    grimeHeight = 0.0,
    grimeStrength = 0.0,
    grimeTint = [0.48, 0.46, 0.42],
    puddleStrength = 0.0,
    puddleScale = 0.16,
    puddleThreshold = 0.56,
    puddleRoughness = 0.14,
    puddleDarken = 0.62,
    puddleSheen = [0.24, 0.34, 0.44], // sky colour a puddle picks up at a grazing angle
    upwardTint = null,
    upwardStrength = 0.0,
    edgeWear = 0.0,
    edgeTint = [0.76, 0.80, 0.84],
    rainStreaks = 0.0,
    microBump = 0.0,
    wetRipples = 0.0,
    rimStrength = 0.0,
    rimTint = [0.16, 0.28, 0.38],
    scratches = 0.0,
    stains = 0.0,
    wetness = 0.0,
    timeUniform = null,
  } = {}
) {
  const cacheKey = `sh-pbr-v4-${key}`;
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uShHigh = sharedPbrHigh;
    if (timeUniform) {
      shader.uniforms.uShTime = timeUniform;
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vShWorldPos;
        varying vec3 vShWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 shWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          shWp = instanceMatrix * shWp;
        #endif
        shWp = modelMatrix * shWp;
        vShWorldPos = shWp.xyz;
        mat3 shNormMat = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          shNormMat = shNormMat * mat3(instanceMatrix);
        #endif
        vShWorldNormal = normalize(shNormMat * objectNormal);`
      );

    const hasGrime = grimeHeight > 0.001 && grimeStrength > 0.001;
    const hasPuddles = puddleStrength > 0.001;
    const hasUpward = upwardTint && upwardStrength > 0.001;
    const hasEdgeWear = edgeWear > 0.001;
    const hasRainStreaks = rainStreaks > 0.001;
    const hasMicroBump = microBump > 0.001;
    const hasWetRipples = wetRipples > 0.001 && hasPuddles && Boolean(timeUniform);
    const hasRim = rimStrength > 0.001;
    const hasScratches = scratches > 0.001;
    const hasStains = stains > 0.001;
    const hasWetness = wetness > 0.001;

    const colorPatch = /* glsl */ `
      #include <color_fragment>
      vec3 shAbsN = abs(vShWorldNormal);
      vec2 shFaceUv = shAbsN.y > 0.65 ? vShWorldPos.xz : (shAbsN.x > shAbsN.z ? vShWorldPos.zy : vShWorldPos.xy);
      float shMacro = shMacroNoise(shFaceUv * ${macroScale.toFixed(4)});
      float shMacroSigned = (shMacro - 0.5) * 2.0;
      vec2 shRotUv = mat2(0.8, -0.6, 0.6, 0.8) * shFaceUv;
      float shMicro = ((shValueNoise2D(shFaceUv * 5.6) * 0.62 + shValueNoise2D(shRotUv * 12.4 + vec2(3.7, -8.1)) * 0.38) - 0.5) * 2.0;
      diffuseColor.rgb *= (1.0 + shMacroSigned * ${macroColorAmp.toFixed(4)} + shMicro * 0.032);
      float shEdgeMask = 0.0;
      float shStreakMask = 0.0;
      float shStain = 0.0;
      float shScratch = 0.0;
      float shWet = 0.0;
      ${
        hasStains
          ? `
      if (uShHigh > 0.5) {
        // Blotchy oil / soot stains: darker and slicker than the surface around them.
        float shStainN = shValueNoise2D(shFaceUv * 1.35 + vec2(7.1, 2.3)) * 0.68 + shValueNoise2D(shRotUv * 4.7) * 0.32;
        shStain = smoothstep(0.54, 0.78, shStainN) * ${stains.toFixed(3)};
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.63, 0.58), shStain);
      }`
          : ''
      }
      ${
        hasWetness
          ? `
      if (uShHigh > 0.5) {
        // Damp patches: mostly on up-facing surfaces, partly clinging to walls.
        shWet = smoothstep(0.36, 0.66, shMacroNoise(shFaceUv * 0.62 + vec2(-5.3, 8.9))) *
          mix(0.45, 1.0, smoothstep(0.4, 0.95, vShWorldNormal.y)) * ${wetness.toFixed(3)};
        diffuseColor.rgb *= 1.0 - 0.2 * shWet;
      }`
          : ''
      }
      ${
        hasGrime
          ? `
      float shGrimeNoise = shValueNoise2D(shFaceUv * 0.72 + vec2(1.9, -3.4));
      float shGrimeH = clamp(1.0 - (vShWorldPos.y - 0.02) / ${grimeHeight.toFixed(3)}, 0.0, 1.0);
      float shGrimeMask = shGrimeH * shGrimeH * (0.68 + 0.52 * shGrimeNoise) * ${grimeStrength.toFixed(4)};
      float shWallWeight = mix(0.28, 1.0, 1.0 - abs(vShWorldNormal.y));
      float shGrimeFinal = clamp(shGrimeMask * shWallWeight, 0.0, 0.78);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(${grimeTint[0].toFixed(3)}, ${grimeTint[1].toFixed(3)}, ${grimeTint[2].toFixed(3)}), shGrimeFinal);
      `
          : ''
      }
      ${
        hasRainStreaks
          ? `
      if (uShHigh > 0.5) {
        float shVertWall = 1.0 - abs(vShWorldNormal.y);
        float shStreakCoord = (abs(vShWorldNormal.x) > abs(vShWorldNormal.z) ? vShWorldPos.z : vShWorldPos.x);
        float shColNoise = shValueNoise2D(vec2(shStreakCoord * 3.8, vShWorldPos.y * 0.22));
        float shColFine = shValueNoise2D(vec2(shStreakCoord * 11.5 + 3.1, vShWorldPos.y * 0.55));
        shStreakMask = smoothstep(0.56, 0.88, shColNoise * 0.65 + shColFine * 0.35) * shVertWall * ${rainStreaks.toFixed(3)};
        diffuseColor.rgb *= mix(1.0, 0.62, shStreakMask);
      }
      `
          : ''
      }
      ${
        hasEdgeWear
          ? `
      if (uShHigh > 0.5) {
        vec3 shN = normalize(vShWorldNormal);
        float shCurv = length(fwidth(shN));
        float shWearTex = shValueNoise2D(shFaceUv * 6.2 + vec2(4.1, -2.7));
        shEdgeMask = smoothstep(0.036, 0.16, shCurv) * smoothstep(0.26, 0.80, shWearTex) * ${edgeWear.toFixed(3)};
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 1.42, vec3(${edgeTint[0].toFixed(3)}, ${edgeTint[1].toFixed(3)}, ${edgeTint[2].toFixed(3)}), 0.52), clamp(shEdgeMask, 0.0, 0.72));
      }
      `
          : ''
      }
      ${
        hasScratches
          ? `
      if (uShHigh > 0.5) {
        // Fine scuffs in two directions; faded by pixel footprint so they never shimmer at range.
        float shScFade = 1.0 - smoothstep(0.005, 0.018, length(fwidth(shFaceUv)));
        float shSc = max(
          shValueNoise2D(vec2(shRotUv.x * 3.0, shRotUv.y * 58.0)),
          shValueNoise2D(vec2(shFaceUv.x * 47.0 + 9.0, shFaceUv.y * 2.4)) - 0.05);
        shScratch = smoothstep(0.72, 0.92, shSc) * shScFade * ${scratches.toFixed(3)};
        diffuseColor.rgb *= 1.0 + 0.55 * shScratch;
      }`
          : ''
      }
      ${
        hasUpward
          ? `
      float shUpMask = smoothstep(0.55, 0.96, vShWorldNormal.y) * (0.65 + 0.35 * shMacro) * ${upwardStrength.toFixed(4)};
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(${upwardTint[0].toFixed(3)}, ${upwardTint[1].toFixed(3)}, ${upwardTint[2].toFixed(3)}), shUpMask);
      `
          : ''
      }
      float shPuddleMask = 0.0;
      ${
        hasPuddles
          ? `
      float shUpFace = smoothstep(0.72, 0.96, vShWorldNormal.y);
      float shPNoise = shMacroNoise(vShWorldPos.xz * ${puddleScale.toFixed(4)} + vec2(4.2, -9.1));
      float shPDetail = shValueNoise2D(vShWorldPos.xz * ${(puddleScale * 3.1).toFixed(4)});
      shPuddleMask = smoothstep(${puddleThreshold.toFixed(3)}, ${(puddleThreshold + 0.20).toFixed(3)}, shPNoise * 0.76 + shPDetail * 0.24) * shUpFace * ${puddleStrength.toFixed(4)};
      diffuseColor.rgb *= mix(1.0, ${puddleDarken.toFixed(3)}, shPuddleMask);
      `
          : ''
      }
    `;

    const roughPatch = /* glsl */ `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + shMacroSigned * ${macroRoughAmp.toFixed(4)} + shMicro * 0.052, 0.06, 1.0);
      ${hasStains ? `roughnessFactor = mix(roughnessFactor, 0.30, shStain * 0.7);` : ''}
      ${hasWetness ? `roughnessFactor = mix(roughnessFactor, 0.14, shWet * 0.82);` : ''}
      ${hasScratches ? `roughnessFactor = mix(roughnessFactor, 0.15, shScratch * 0.85);` : ''}
      ${
        hasRainStreaks
          ? `roughnessFactor = mix(roughnessFactor, 0.2, shStreakMask * 0.8);`
          : ''
      }
      ${
        hasEdgeWear
          ? `roughnessFactor = mix(roughnessFactor, 0.18, clamp(shEdgeMask * 0.85, 0.0, 0.85));`
          : ''
      }
      ${
        hasPuddles
          ? `roughnessFactor = mix(roughnessFactor, ${puddleRoughness.toFixed(3)}, shPuddleMask);`
          : ''
      }
    `;

    const normalPatch =
      hasMicroBump || hasWetRipples
        ? /* glsl */ `
      #include <normal_fragment_maps>
      if (uShHigh > 0.5) {
        float shCamDist = length(vViewPosition);
        float shDistFade = 1.0 - smoothstep(3.5, 16.0, shCamDist);
        ${
          hasMicroBump
            ? `
        if (shDistFade > 0.01) {
          float shBumpVal = (shMicro * 0.5 + 0.5) * ${microBump.toFixed(4)} * shDistFade;
          vec3 shDpx = dFdx(vViewPosition);
          vec3 shDpy = dFdy(vViewPosition);
          float shDhx = dFdx(shBumpVal);
          float shDhy = dFdy(shBumpVal);
          vec3 shR1 = cross(shDpy, normal);
          vec3 shR2 = cross(normal, shDpx);
          float shDet = dot(shDpx, shR1);
          if (abs(shDet) > 1e-5) {
            vec3 shGrad = sign(shDet) * (shDhx * shR1 + shDhy * shR2) / max(abs(shDet), 1e-3);
            normal = normalize(normal - clamp(shGrad, vec3(-0.26), vec3(0.26)));
          }
        }`
            : ''
        }
        ${
          hasWetRipples
            ? `
        if (shPuddleMask > 0.05 && shDistFade > 0.01) {
          // Analytic world-space ripple normal gradient (zero 2x2 pixel-quad specular speckle).
          float shEps = 0.025;
          float shRc = shRainRipples(vShWorldPos.xz, uShTime);
          float shRx = shRainRipples(vShWorldPos.xz + vec2(shEps, 0.0), uShTime);
          float shRz = shRainRipples(vShWorldPos.xz + vec2(0.0, shEps), uShTime);
          float shRipAmp = shPuddleMask * shDistFade * ${(wetRipples * 2.2).toFixed(4)};
          vec3 shRipWorld = vec3((shRc - shRx) / shEps * shRipAmp, 0.0, (shRc - shRz) / shEps * shRipAmp);
          vec3 shRipView = mat3(viewMatrix) * shRipWorld;
          normal = normalize(normal + clamp(shRipView, vec3(-0.22), vec3(0.22)));
        }`
            : ''
        }
      }
    `
        : null;

    const rimPatch =
      hasRim || hasPuddles
        ? /* glsl */ `
      #include <lights_fragment_end>
      if (uShHigh > 0.5) {
        vec3 shV = normalize(vViewPosition);
        float shFres = pow(1.0 - clamp(dot(normal, shV), 0.0, 1.0), 3.4);
        ${
          hasRim
            ? `reflectedLight.indirectSpecular += vec3(${rimTint[0].toFixed(3)}, ${rimTint[1].toFixed(3)}, ${rimTint[2].toFixed(3)}) * shFres * ${rimStrength.toFixed(3)} * (1.0 - roughnessFactor * 0.58);`
            : ''
        }
        ${
          hasPuddles
            ? `reflectedLight.indirectSpecular += vec3(${puddleSheen.map((v) => v.toFixed(3)).join(', ')}) * shFres * shPuddleMask * 0.55;`
            : ''
        }
      }
    `
        : null;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uShHigh;
        ${timeUniform ? 'uniform float uShTime;' : ''}
        varying vec3 vShWorldPos;
        varying vec3 vShWorldNormal;
        ${SHARED_GLSL_HELPERS}`
      )
      .replace('#include <color_fragment>', colorPatch)
      .replace('#include <roughnessmap_fragment>', roughPatch);

    if (normalPatch) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', normalPatch);
    }
    if (rimPatch) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', rimPatch);
    }
  };
  material.needsUpdate = true;
}

/**
 * Enhances instanced foliage cards with gentle GPU vertex wind sway,
 * upper-canopy sunlit warmth, backlit leaf subsurface translucency, and a sheen that never whites out.
 */
export function enhanceFoliageMaterial(material, { timeUniform, sunDir }) {
  const sunNorm = sunDir.clone().normalize();
  material.customProgramCacheKey = () => 'sh-foliage-wind-sss-v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uShTime = timeUniform;
    shader.uniforms.uShSunDir = { value: sunNorm };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uShTime;
        varying vec3 vShLeafWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 shLeafInst = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          shLeafInst = instanceMatrix * shLeafInst;
        #endif
        vec3 shLeafWorld = (modelMatrix * shLeafInst).xyz;
        float shPhase = shLeafWorld.x * 0.55 + shLeafWorld.z * 0.47 + shLeafWorld.y * 0.35;
        float shGust = sin(uShTime * 1.45 + shPhase) * 0.045 + sin(uShTime * 3.1 + shPhase * 1.9) * 0.018;
        float shSwayWeight = clamp(uv.y, 0.0, 1.0) * smoothstep(0.8, 3.2, shLeafWorld.y);
        transformed.x += shGust * shSwayWeight;
        transformed.z += cos(uShTime * 1.2 + shPhase * 0.85) * 0.032 * shSwayWeight;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 shWpLeaf = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          shWpLeaf = instanceMatrix * shWpLeaf;
        #endif
        vShLeafWorldPos = (modelMatrix * shWpLeaf).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uShSunDir;
        varying vec3 vShLeafWorldPos;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // The cards' normals lean up and out, so many point away from the eye. There Fresnel turns the leaf
        // into a mirror of the sky and washes it white: keep the sheen for leaves that face the camera.
        float shLeafFacing = smoothstep(0.05, 0.6, dot(normal, normalize(vViewPosition)));
        reflectedLight.indirectSpecular *= 0.45 * shLeafFacing;
        reflectedLight.directSpecular *= 0.6 * shLeafFacing;
        vec3 shViewToWorld = normalize(cameraPosition - vShLeafWorldPos);
        float shBacklit = pow(clamp(dot(shViewToWorld, -uShSunDir), 0.0, 1.0), 3.0);
        float shCrownLift = smoothstep(2.2, 6.2, vShLeafWorldPos.y);
        vec3 shSssTint = diffuseColor.rgb * vec3(1.18, 1.28, 0.52);
        reflectedLight.directDiffuse += shSssTint * (shBacklit * 0.38 + shCrownLift * 0.14);`
      );
  };
  material.needsUpdate = true;
}

/**
 * Generates procedural architectural window maps (albedo + roughness + normal)
 * with recessed interior room depth, warm sunlit curtain hints, dark mullions,
 * and crisp reflective glass panes.
 */
export function createWindowGlassMaps() {
  const size = 256;

  // 1. Albedo (sRGB): dark architectural mullions framing softly lit reflective glass panes.
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const c = colorCanvas.getContext('2d');

  // Deep cool coastal glass base with vertical sky-reflection gradient.
  const baseGrad = c.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0.0, '#466f8c');
  baseGrad.addColorStop(0.45, '#2b4d66');
  baseGrad.addColorStop(1.0, '#1a2f40');
  c.fillStyle = baseGrad;
  c.fillRect(0, 0, size, size);

  // Subtle interior depth: soft warm upper-room glow + venetian blind/curtain folds.
  const warmGlow = c.createRadialGradient(size * 0.5, size * 0.62, 12, size * 0.5, size * 0.56, size * 0.52);
  warmGlow.addColorStop(0.0, 'rgba(214, 178, 122, 0.32)');
  warmGlow.addColorStop(0.55, 'rgba(130, 120, 104, 0.14)');
  warmGlow.addColorStop(1.0, 'rgba(18, 28, 38, 0.0)');
  c.fillStyle = warmGlow;
  c.fillRect(0, 0, size, size);

  // Delicate diagonal sky reflection streak across panes.
  c.save();
  c.fillStyle = 'rgba(218, 240, 255, 0.16)';
  c.beginPath();
  c.moveTo(0, size * 0.25);
  c.lineTo(size * 0.72, 0);
  c.lineTo(size, 0);
  c.lineTo(0, size * 0.62);
  c.closePath();
  c.fill();
  c.restore();

  // Horizontal subtle blinds near top third of each window.
  c.fillStyle = 'rgba(22, 34, 44, 0.22)';
  for (let y = 16; y < 86; y += 9) {
    c.fillRect(10, y, size - 20, 3);
  }

  // Painted harbour-slate wooden mullions & muntin crossbars.
  const drawFrame = (ctx, fill) => {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, size, 12);
    ctx.fillRect(0, size - 14, size, 14);
    ctx.fillRect(0, 0, 12, size);
    ctx.fillRect(size - 12, 0, 12, size);
    // Center vertical mullion & upper transom bar.
    ctx.fillRect(size * 0.5 - 5, 0, 10, size);
    ctx.fillRect(0, size * 0.36 - 4, size, 8);
    ctx.fillRect(0, size * 0.68 - 3, size, 6);
  };
  drawFrame(c, '#202b34');

  // Subtle sunlit highlight lip along mullions.
  c.fillStyle = 'rgba(198, 212, 224, 0.18)';
  c.fillRect(12, 12, size - 24, 2);
  c.fillRect(12, size * 0.36 + 4, size - 24, 2);

  // 2. Roughness map (Linear): glossy glass panes (0.09) vs matte mullions (0.76).
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const r = roughCanvas.getContext('2d');
  r.fillStyle = '#1c1c1c'; // smooth glass ~0.11
  r.fillRect(0, 0, size, size);
  // Subtle dust/coastal salt variation near bottom sill.
  const dustGrad = r.createLinearGradient(0, size * 0.72, 0, size);
  dustGrad.addColorStop(0.0, 'rgba(120, 120, 120, 0.0)');
  dustGrad.addColorStop(1.0, 'rgba(120, 120, 120, 0.42)');
  r.fillStyle = dustGrad;
  r.fillRect(0, size * 0.72, size, size * 0.28);
  drawFrame(r, '#c8c8c8'); // matte wood/metal mullions ~0.78

  // 3. Normal map (Linear): subtle beveled mullions & slight glass pane curvature.
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const n = normCanvas.getContext('2d');
  n.fillStyle = 'rgb(128, 128, 255)';
  n.fillRect(0, 0, size, size);
  // Bevel edges around mullions so sun catches crisp frame glints.
  n.fillStyle = 'rgb(128, 170, 245)';
  n.fillRect(12, 12, size - 24, 3);
  n.fillRect(12, size * 0.36 + 4, size - 24, 3);
  n.fillStyle = 'rgb(128, 86, 245)';
  n.fillRect(12, size - 17, size - 24, 3);
  n.fillRect(12, size * 0.36 - 7, size - 24, 3);
  n.fillStyle = 'rgb(170, 128, 245)';
  n.fillRect(12, 12, 3, size - 24);
  n.fillRect(size * 0.5 + 5, 12, 3, size - 24);
  n.fillStyle = 'rgb(86, 128, 245)';
  n.fillRect(size - 15, 12, 3, size - 24);
  n.fillRect(size * 0.5 - 8, 12, 3, size - 24);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 4;

  return { map, roughnessMap, normalMap };
}

/**
 * Generates a woven canvas normal + roughness pair with subtle panel seam ribs
 * for THEN harbour shop awnings & market canopies.
 */
export function createWovenCanvasMaps() {
  const size = 256;

  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const n = normCanvas.getContext('2d');
  n.fillStyle = 'rgb(128, 128, 255)';
  n.fillRect(0, 0, size, size);

  // Fine basket-weave threads.
  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const alt = ((x + y) >> 2) & 1;
      n.fillStyle = alt ? 'rgb(142, 120, 252)' : 'rgb(114, 136, 252)';
      n.fillRect(x, y, 2, 4);
    }
  }

  // Vertical awning panel seam ribs every 64 px.
  for (let x = 0; x < size; x += 64) {
    n.fillStyle = 'rgb(172, 128, 240)';
    n.fillRect(x, 0, 3, size);
    n.fillStyle = 'rgb(88, 128, 240)';
    n.fillRect(x + 3, 0, 3, size);
  }

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const r = roughCanvas.getContext('2d');
  r.fillStyle = '#dadada';
  r.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 64) {
    r.fillStyle = '#c2c2c2';
    r.fillRect(x, 0, 28, size);
    r.fillStyle = '#efefef';
    r.fillRect(x + 28, 0, 36, size);
  }

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 4;

  return { normalMap, roughnessMap };
}

/**
 * Generates a compact 128x128 ripstop tactical weave micro-normal map
 * so soldier fatigues, rigs, and armor plates catch realistic grazing light.
 */
export function createTacticalWeaveNormalMap() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgb(128, 128, 255)';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const grid = x % 16 === 0 || y % 16 === 0;
      if (grid) {
        ctx.fillStyle = 'rgb(148, 148, 246)';
      } else {
        const checker = ((x ^ y) >> 2) & 1;
        ctx.fillStyle = checker ? 'rgb(138, 122, 252)' : 'rgb(118, 134, 252)';
      }
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a single-draw-call animated coastal harbour sea vista beyond THEN's east seawall.
 * Includes animated dual-octave wave normals, Fresnel sky reflection, late-morning sun
 * specular sparkles, shoreline foam along the seawall edge, and seamless exponential fog.
 */
export function createHarbourWaterVista({ layer, timeUniform, sunDir, fogColor = '#86c8f5', fogDensity = 0.0056 }) {
  const uniforms = {
    uTime: timeUniform,
    uSunDir: { value: sunDir.clone().normalize() },
    uFogColor: { value: new THREE.Color(fogColor) },
    uFogDensity: { value: fogDensity },
  };

  const material = new THREE.ShaderMaterial({
    name: 'SecondHandHarbourWaterShader',
    uniforms,
    transparent: false,
    depthWrite: true,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;

      float waveHeight(vec2 p, float t) {
        float w1 = sin(p.x * 0.42 + p.y * 0.18 + t * 1.15) * 0.45;
        float w2 = sin(p.x * -0.28 + p.y * 0.56 + t * 1.48) * 0.32;
        float w3 = sin(p.x * 1.15 + p.y * 0.92 - t * 2.1) * 0.14;
        float w4 = cos(p.x * 1.85 - p.y * 1.45 + t * 2.65) * 0.09;
        return w1 + w2 + w3 + w4;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float eps = 0.18;
        float hC = waveHeight(p, uTime);
        float hX = waveHeight(p + vec2(eps, 0.0), uTime);
        float hZ = waveHeight(p + vec2(0.0, eps), uTime);

        vec3 N = normalize(vec3((hC - hX) * 0.55, 1.0, (hC - hZ) * 0.55));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float dist = length(cameraPosition - vWorldPos);

        // Coastal Aegean depth gradient (bright turquoise shallows near seawall -> rich marine blue offshore).
        float shoreFactor = clamp((vWorldPos.x - 19.2) / 38.0, 0.0, 1.0);
        vec3 shallowCol = vec3(0.07, 0.36, 0.44);
        vec3 deepCol = vec3(0.03, 0.16, 0.34);
        vec3 waterBase = mix(shallowCol, deepCol, shoreFactor);

        // Fresnel coastal sky reflection.
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.2);
        vec3 skyRefl = mix(vec3(0.28, 0.58, 0.88), vec3(0.68, 0.88, 1.0), clamp(1.0 - V.y * 1.8, 0.0, 1.0));

        // Sun specular shimmer + crisp coastal glints.
        vec3 H = normalize(uSunDir + V);
        float ndh = clamp(dot(N, H), 0.0, 1.0);
        float specBroad = pow(ndh, 38.0) * 0.45;
        float specGlint = pow(ndh, 240.0) * 2.6;
        vec3 sunCol = vec3(1.6, 1.42, 1.12);

        // Gentle seawall shoreline surf foam along x ~ 19.5..22.5.
        float foamWave = sin(vWorldPos.z * 0.9 + uTime * 1.8) * 0.6 + sin(vWorldPos.z * 2.3 - uTime * 2.4) * 0.35;
        float shoreDist = vWorldPos.x - 19.6 + foamWave * 0.45;
        float foam = smoothstep(2.4, 0.2, shoreDist) * (0.55 + 0.45 * sin(shoreDist * 4.5 - uTime * 3.0));

        vec3 col = mix(waterBase, skyRefl, clamp(fresnel * 0.82, 0.0, 0.88));
        col += sunCol * (specBroad + specGlint);
        col = mix(col, vec3(0.84, 0.92, 0.96), clamp(foam * 0.65, 0.0, 0.72));

        // Exponential fog matching scene.fog so the harbour merges seamlessly into the sky horizon.
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const geometry = new THREE.PlaneGeometry(135, 190, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'merrow-then-harbour-water';
  mesh.position.set(86, -2.2, 0);
  mesh.layers.set(layer);
  mesh.receiveShadow = false;
  mesh.castShadow = false;

  return { mesh, geometry, material, uniforms };
}
