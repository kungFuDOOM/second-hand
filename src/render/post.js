import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { QUALITY_TIERS } from '../core/settings.js';
import { blackoutLevel } from './recoveryLights.js';

const THEN_ACCENT = new THREE.Color('#f4b942');
const NOW_ACCENT = new THREE.Color('#46d8d2');
const _scratchClearColor = new THREE.Color();

const BASE_CA = 0.0; // Zero chromatic aberration at rest; small CA during shifts only
const SHIFT_EDGE_TINT_PEAK = 0.12;
const SHIFT_EDGE_TINT_DURATION = 0.28; // edge-only destination tint decay
const SHIFT_SHOCKWAVE_DURATION = 0.35; // expanding radial shockwave ring
const SHIFT_SURGE_DURATION = 0.5; // full 0.5 s shift surge (4 hard clockwise tick steps)
const SHIFT_SWEEP_PEAK = 0.42;
const SHIFT_SWEEP_DURATION = 0.12;
const SHIFT_CA_DURATION = 0.35; // CA spike follows the shockwave ring
const SHIFT_CA_PEAK = 0.0068;
const REDUCED_FLASH_CA_PEAK = 0.0024;
const EXIT_CA_SNAP = 0.0042;
const LOCKOUT_CA_SNAP = 0.0028;

const DUAL_FOV_DEG = 3;

const AO_DEFAULT = Object.freeze({ radius: 0.62, scale: 1.08, blend: 0.78 });

/** Things the ambient occlusion pre-pass must not draw. */
export function isNoSurface(object) {
  if (object.isSprite || object.userData.skipAO) return true;
  const m = object.material;
  return Boolean(m && m.isShaderMaterial && m.transparent && !m.depthWrite);
}

/**
 * Half-resolution GTAOPass wrapper so world ambient occlusion stays fast
 * while full-res color is preserved by the blend pass.
 */
class HalfResGTAOPass extends GTAOPass {
  constructor(scene, camera, width, height) {
    const halfW = Math.max(1, Math.floor(width * 0.5));
    const halfH = Math.max(1, Math.floor(height * 0.5));
    super(scene, camera, halfW, halfH);

    this.output = GTAOPass.OUTPUT.Default;
    this.blendIntensity = AO_DEFAULT.blend;
    this.updateGtaoMaterial({
      radius: AO_DEFAULT.radius,
      distanceExponent: 1.55,
      thickness: 1.35,
      scale: AO_DEFAULT.scale,
      samples: 14,
      distanceFallOff: 1.0,
      screenSpaceRadius: false,
    });
    this.updatePdMaterial({
      lumaPhi: 10.0,
      depthPhi: 2.2,
      normalPhi: 3.2,
      radius: 4.0,
      radiusExponent: 1.5,
      rings: 2.0,
      samples: 12,
    });
  }

  setSize(width, height) {
    const halfW = Math.max(1, Math.floor(width * 0.5));
    const halfH = Math.max(1, Math.floor(height * 0.5));
    super.setSize(halfW, halfH);
  }

  /**
   * The normal pre-pass draws everything as a solid surface. Glows are light, not surfaces: sprites and
   * anything marked userData.skipAO stay out, or they leave a dark occluded square around themselves.
   * See-through effects with a vertex shader of their own stay out too: the override material does not run
   * that shader, so it draws them somewhere else entirely (a rail beam packs its path into the instance
   * matrix, and came out as a black wedge across the screen).
   */
  _overrideVisibility() {
    super._overrideVisibility();
    const cache = this._visibilityCache;
    this.scene.traverseVisible((object) => {
      if (isNoSurface(object)) cache.push(object);
    });
    for (const object of cache) object.visible = false;
  }
}

/**
 * Renders the separate first-person viewmodel scene into the active HDR buffer
 * after clearing depth only, so weapon/Escapement emissives participate in bloom
 * without clipping world geometry or receiving world-space GTAO halos.
 */
class ViewmodelPass extends Pass {
  constructor(vmScene, vmCamera) {
    super();
    this.vmScene = vmScene;
    this.vmCamera = vmCamera;
    this.needsSwap = false;
  }

  render(renderer, _writeBuffer, readBuffer) {
    if (!this.vmScene || !this.vmCamera || this.vmScene.children.length === 0) return;
    const prevAutoClear = renderer.autoClear;
    const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;

    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.clearDepth();
    this.vmCamera.updateMatrixWorld();
    renderer.render(this.vmScene, this.vmCamera);

    renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
    renderer.autoClear = prevAutoClear;
  }
}

/**
 * HDR color grade + shift surge optical shader (single pass, zero extra render targets):
 * - Hard-cut THEN (0) / NOW (1) split-tone + persistent NOW cold desaturation, soft vignette,
 *   and very faint static screen-edge clock ticks
 * - Radial shockwave ring expanding from center over 0.35 s (refracts UVs on High; CA-only
 *   with fewer taps on Low)
 * - Chromatic aberration spike following the ring + 1-frame CA snap on surge exit
 * - 12 thin radial screen-edge clock tick marks flicking clockwise in 4 hard steps during the 0.5 s surge
 * - Edge-only destination timeline tint (peak alpha 0.12; zero full-screen flash)
 * - NaN-safe GLSL (no unsafe pow(), guarded normalize/divisions)
 */
const GradeShader = {
  name: 'SecondHandGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uTimeline: { value: 0.0 },
    uAspect: { value: 16.0 / 9.0 },
    uLowQuality: { value: 0.0 },
    uFlash: { value: 0.0 },
    uFlashColor: { value: THEN_ACCENT.clone() },
    uSweepProgress: { value: 0.0 },
    uSweepIntensity: { value: 0.0 },
    uSweepColor: { value: THEN_ACCENT.clone() },
    uShockwaveProgress: { value: 0.0 },
    uShockwaveStrength: { value: 0.0 },
    uSurgeProgress: { value: 0.0 },
    uSurgeIntensity: { value: 0.0 },
    uTickStep: { value: 0.0 },
    uTickStepDecay: { value: 0.0 },
    uChromaticFringe: { value: BASE_CA },
    uVignette: { value: 0.10 },
    uLook: { value: new THREE.Vector4(0, 0, 0, 0) }, // per level: contrast, split tone, vignette, gain
    uFlashScale: { value: 1.0 },
    uCaScale: { value: 1.0 },
    uLowHealth: { value: 0.0 },
    uDeathFade: { value: 0.0 },
    uWash: { value: new THREE.Color(0, 0, 0) }, // cutscene flash, added over the whole frame
    uSceneVignette: { value: 0.0 },
    uPushback: { value: 0.0 }, // glitch after hurried shifts, 0 to 1
    uPushSeed: { value: 0.0 },
    uDual: { value: 0.0 }, // both eras open: the grade stands between the two
    uBlackout: { value: 0.0 }, // level 5 with the power out, 0 to 1 (render/recoveryLights.js)
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTimeline;
    uniform float uAspect;
    uniform float uLowQuality;
    uniform float uFlash;
    uniform vec3 uFlashColor;
    uniform float uSweepProgress;
    uniform float uSweepIntensity;
    uniform vec3 uSweepColor;
    uniform float uShockwaveProgress;
    uniform float uShockwaveStrength;
    uniform float uSurgeProgress;
    uniform float uSurgeIntensity;
    uniform float uTickStep;
    uniform float uTickStepDecay;
    uniform float uChromaticFringe;
    uniform float uVignette;
    uniform vec4 uLook;
    uniform float uFlashScale;
    uniform float uCaScale;
    uniform float uLowHealth;
    uniform float uDeathFade;
    uniform vec3 uWash;
    uniform float uSceneVignette;
    uniform float uPushback;
    uniform float uPushSeed;
    uniform float uBlackout;
    uniform float uDual;

    varying vec2 vUv;

    const float TWO_PI = 6.28318530718;
    const float TICK_SECTOR = 0.523598775598; // TWO_PI / 12.0 (30 deg)

    void main() {
      vec2 centered = vUv - 0.5;
      float safeAspect = max(uAspect, 0.25);
      vec2 aspectCentered = vec2(centered.x * safeAspect, centered.y);
      float aspectRadius = length(aspectCentered);
      vec2 radialDir = aspectRadius > 1e-4 ? (aspectCentered / aspectRadius) : vec2(0.0, 1.0);
      vec2 radialUvDir = vec2(radialDir.x / safeAspect, radialDir.y);
      float distSq = dot(centered, centered);

      // Expanding radial shockwave ring (0 -> 1 over 0.35 s, Gaussian ring band).
      float maxRadius = length(vec2(0.5 * safeAspect, 0.5));
      float waveR = mix(0.04, maxRadius * 1.04, clamp(uShockwaveProgress, 0.0, 1.0));
      float ringDist = (aspectRadius - waveR) / 0.068;
      float ringBand = uShockwaveStrength > 0.001
        ? exp(-(ringDist * ringDist)) * uShockwaveStrength
        : 0.0;
      float ringRimDist = (aspectRadius - waveR) / 0.014;
      float ringRim = uShockwaveStrength > 0.001
        ? exp(-(ringRimDist * ringRimDist)) * uShockwaveStrength
        : 0.0;

      // Chromatic aberration: small CA during shifts only (0 at rest).
      float ringCa = ringBand * 0.009 * uCaScale;
      vec2 caOffset = centered * distSq * ((uChromaticFringe + uPushback * 0.022) * uCaScale) + radialUvDir * ringCa;
      float caMag = abs(caOffset.x) + abs(caOffset.y);

      // Pushback: a few thin slices of the picture slip sideways, mostly toward the edges.
      vec2 gUv = vUv;
      if (uPushback > 0.001) {
        float slice = floor(vUv.y * 54.0 + uPushSeed * 11.0);
        float h = fract(sin(slice * 12.9898 + uPushSeed * 78.233) * 43758.5453);
        float slip = (fract(h * 91.7) - 0.5) * step(0.8, h);
        gUv.x = clamp(vUv.x + slip * uPushback * 0.03 * smoothstep(0.0, 0.3, abs(centered.x)), 0.001, 0.999);
      }

      vec3 color;
      float alpha;

      if (uLowQuality > 0.5) {
        // Low tier: no refraction, fewer texture taps (1 tap at rest, 2 taps during CA spike).
        vec4 centerSample = texture2D(tDiffuse, gUv);
        alpha = centerSample.a;
        if (caMag > 0.0005) {
          float rShift = texture2D(tDiffuse, clamp(gUv + caOffset, 0.001, 0.999)).r;
          color = vec3(rShift, centerSample.g, centerSample.b);
        } else {
          color = centerSample.rgb;
        }
      } else if (caMag <= 0.00015 && ringBand <= 0.001) {
        // High tier at rest: crisp single tap with zero CA blur.
        vec4 centerSample = texture2D(tDiffuse, gUv);
        color = centerSample.rgb;
        alpha = centerSample.a;
      } else {
        // High tier during shift: subtle radial refraction inside the shockwave ring + 3-tap CA.
        float refractGain = max(uFlashScale, 0.25);
        vec2 refractOffset = radialUvDir * (ringBand * 0.020 * refractGain);
        vec2 sampleUv = clamp(gUv - refractOffset, 0.001, 0.999);
        float r = texture2D(tDiffuse, clamp(sampleUv + caOffset, 0.001, 0.999)).r;
        vec4 centerSample = texture2D(tDiffuse, sampleUv);
        float b = texture2D(tDiffuse, clamp(sampleUv - caOffset, 0.001, 0.999)).b;
        color = vec3(r, centerSample.g, b);
        alpha = centerSample.a;
      }

      float isNow = mix(step(0.5, uTimeline), 0.5, uDual * 0.62);
      float isHigh = 1.0 - step(0.5, uLowQuality);
      const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

      // High only: 4-tap clarity (unsharp mask on the luma ratio, clamped so emissives don't halo).
      if (isHigh > 0.5) {
        vec2 px = 1.6 / vec2(textureSize(tDiffuse, 0));
        float around = 0.25 * (
          dot(texture2D(tDiffuse, gUv + px).rgb, LUMA) +
          dot(texture2D(tDiffuse, gUv - px).rgb, LUMA) +
          dot(texture2D(tDiffuse, gUv + vec2(px.x, -px.y)).rgb, LUMA) +
          dot(texture2D(tDiffuse, gUv + vec2(-px.x, px.y)).rgb, LUMA));
        // Fireflies: a lone pixel far above all four neighbours is a sub-pixel glint on a coat seam or a wet
        // edge, not a light. Cap it before it is sharpened and bloomed into a sparkle.
        float glint = dot(color, LUMA);
        color *= min(1.0, (around * 3.0 + 0.14) / max(glint, 1e-4));
        float ratio = clamp((dot(color, LUMA) + 0.012) / (around + 0.012), 0.72, 1.32);
        color *= 1.0 + (ratio - 1.0) * 0.38;
      }

      color *= 1.0 + uLook.w;

      // Split tone (luma-neutral): cool shadows against warm highlights.
      // THEN cobalt / Mediterranean gold, NOW petrol teal / sodium amber.
      float luma = dot(color, LUMA);
      float shadowMask = 1.0 - smoothstep(0.01, 0.30, luma);
      // Warmth of the incoming pixel (-1 cold .. 1 warm). Cold highlights (fog, LEDs) skip most of the
      // warm highlight tint so they don't wash out to grey.
      float warmth = clamp((color.r - color.b) / (luma + 0.02), -1.0, 1.0);
      float hiMask = smoothstep(0.20, 0.90, luma) * mix(0.3, 1.0, smoothstep(-0.25, 0.10, warmth));
      vec3 shadowTint = mix(vec3(0.88, 0.98, 1.17), vec3(0.80, 0.98, 1.20), isNow);
      vec3 hiTint = mix(vec3(1.13, 1.02, 0.84), vec3(1.17, 1.00, 0.80), isNow);
      vec3 split = mix(vec3(1.0), shadowTint, shadowMask) * mix(vec3(1.0), hiTint, hiMask);
      split = mix(vec3(1.0), split, 1.0 + uLook.y);
      color *= split / mix(1.0, dot(split, LUMA), 0.85);
      // Warm/cold separation: push each pixel further toward the side it already leans to.
      float sep = warmth * mix(0.07, 0.11, isNow);
      color *= vec3(1.0 + sep, 1.0, 1.0 - sep);

      // Filmic S-curve in stops around mid-grey: deepens low-mids harder than it lifts highlights.
      // The boost fades out away from the pivot, so unlike a linear contrast it can never clip to zero.
      float lumaIn = max(dot(color, LUMA), 1e-5);
      float contrastAmt = mix(mix(0.42, 0.62, isHigh), mix(0.46, 0.78, isHigh), isNow) + uLook.x;
      contrastAmt *= 1.0 - 0.42 * uBlackout; // the scene is dark enough by itself: leave its shadows open
      float stops = log2(lumaIn / 0.21);
      color *= exp2(stops * contrastAmt * mix(1.0, 0.55, step(0.0, stops)) * exp(-stops * stops * 0.08));

      // Per-timeline saturation: THEN vivid coastal sunlit midtones;
      // NOW gritty desaturated steel/concrete that pops warm amber fires/sodium and cyan Authority screens.
      float gradedLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float hdrTap = 1.0 - smoothstep(0.88, 2.2, gradedLuma);
      float thenSat = 1.0 + 0.34 * hdrTap;
      float nowWarmHighlight = smoothstep(0.18, 0.88, max(color.r - color.b, 0.0));
      float nowCyanAccent = smoothstep(0.14, 0.65, max(color.b - color.r, 0.0) * smoothstep(0.20, 0.80, color.g));
      float nowSat = mix(mix(0.92, 0.97, isHigh), mix(1.10, 1.24, isHigh), max(nowWarmHighlight, nowCyanAccent * 0.88));
      float targetSat = mix(thenSat, nowSat, isNow);
      float lowHealthDesat = clamp(uLowHealth, 0.0, 1.0) * 0.30;
      targetSat = max(0.45, targetSat - lowHealthDesat);
      color = max(mix(vec3(gradedLuma), color, targetSat), 0.0);

      // Power out: the eye goes to rods. What is dim and not lit warm loses its colour to a cold slate, so the
      // emergency strips, muzzle flashes and the Escapement are the only colours left.
      if (uBlackout > 0.001) {
        float dimLuma = dot(color, LUMA);
        float warmKeep = smoothstep(0.05, 0.6, (color.r - color.b) / (dimLuma + 0.02));
        float keep = max(warmKeep, smoothstep(0.35, 1.1, dimLuma));
        color = mix(color, mix(dimLuma * vec3(0.78, 1.0, 1.27), color, keep), 0.7 * uBlackout);
      }

      // Crisp optical rim highlight along the expanding shockwave ring crest (never blinds center).
      if (ringRim > 0.001) {
        float rimGain = max(uFlashScale, 0.35);
        color += mix(vec3(0.92, 0.96, 1.0), uSweepColor, 0.65) * (ringRim * 0.28 * rimGain);
      }

      // Screen-edge geometry metrics:
      // - edgeDist: 0 at center, 1 at viewport border (for edge tint & perimeter sweep)
      // - distFromEdge: uniform inward distance from nearest border in screen-height units
      float edgeDist = max(abs(centered.x), abs(centered.y)) * 2.0;
      float distFromEdge = min((0.5 - abs(centered.x)) * safeAspect, 0.5 - abs(centered.y));

      // 12 thin radial clock tick marks at the screen edge:
      // - Uniform screen-space length on all 4 borders regardless of aspect ratio
      // - Flick clockwise in 4 hard mechanical steps during the 0.5 s shift surge
      // - Very faint static edge ticks persist while in NOW (0 in THEN when idle)
      if (uSurgeIntensity > 0.001 || isNow > 0.5) {
        float tickAngle = atan(aspectCentered.x, aspectCentered.y); // 0 at 12 o'clock, +clockwise
        float steppedAngle = tickAngle - uTickStep;
        float shifted = steppedAngle + TICK_SECTOR * 0.5;
        float sectorIdx = mod(floor(shifted / TICK_SECTOR), 12.0);
        float localAngle = mod(shifted, TICK_SECTOR) - TICK_SECTOR * 0.5;
        float isCardinal = 1.0 - step(0.5, mod(sectorIdx + 0.1, 3.0));

        float perpDist = abs(localAngle) * max(aspectRadius, 0.001);
        float tickMargin = 0.010;
        float tickMaxDepth = mix(0.052, 0.074, isCardinal);
        float radialSpan = smoothstep(tickMargin - 0.004, tickMargin + 0.004, distFromEdge) *
                           (1.0 - smoothstep(tickMaxDepth - 0.006, tickMaxDepth + 0.006, distFromEdge));

        float lineHalfW = mix(0.0022, 0.0034, isCardinal);
        float tickCore = (1.0 - smoothstep(lineHalfW * 0.45, lineHalfW * 1.45, perpDist)) * radialSpan;

        // Motion-smear tail trailing slightly counter-clockwise right after each hard clockwise flick.
        float trailSpan = step(localAngle, 0.0) * step(-0.075, localAngle);
        float trailFade = smoothstep(-0.075, 0.0, localAngle) * trailSpan * radialSpan;
        float stepStreak = trailFade * uTickStepDecay * 0.42;

        if (uSurgeIntensity > 0.001) {
          float tickGain = max(uFlashScale, 0.35);
          vec3 surgeTickCol = mix(uSweepColor, vec3(1.0, 0.98, 0.92), 0.25);
          color += surgeTickCol * ((tickCore * 0.72 + stepStreak) * uSurgeIntensity * tickGain);
        }

        // Very faint static edge ticks persist in NOW timeline (rest angle = 0 when surge ends).
        if (isNow > 0.5 && uSurgeIntensity <= 0.001) {
          float staticTick = tickCore * 0.05;
          color += vec3(0.54, 0.82, 0.84) * staticTick;
        }
      }

      // Subtle perimeter accent sweep (outer border only, keeps center 100% clear).
      if (uSweepIntensity > 0.001) {
        float angle = atan(centered.x, centered.y);
        float cwNorm = fract(angle / TWO_PI);
        float headDist = uSweepProgress - cwNorm;
        float trailLen = 0.22;
        float inArc = step(0.0, headDist) * step(headDist, trailLen);
        float arcTail = smoothstep(trailLen, 0.0, headDist) * inArc;
        float arcHead = smoothstep(0.035, 0.0, headDist) * inArc;
        float borderMask = smoothstep(0.945, 0.995, edgeDist);
        float outerRim = smoothstep(0.978, 0.998, edgeDist);
        float sweepMask = arcTail * borderMask * 0.36 + arcHead * (borderMask * 0.30 + outerRim * 0.55);
        float sweepGain = max(uFlashScale, 0.35);
        color += uSweepColor * (sweepMask * uSweepIntensity * sweepGain);
      }

      // Destination timeline tint at screen edges ONLY (peak alpha 0.12, zero full-screen wash).
      if (uFlash > 0.0005) {
        float edgeBand = smoothstep(0.64, 1.0, edgeDist);
        float edgeTintAlpha = clamp(uFlash, 0.0, 0.12) * uFlashScale * edgeBand;
        color = mix(color, color + uFlashColor * 0.9, edgeTintAlpha);
      }

      // Cinematic vignette.
      float baseVig = mix(0.06, uVignette, isHigh);
      float nowVigBoost = mix(0.06, 0.145, isHigh);
      float activeVignette = mix(baseVig, baseVig + nowVigBoost, isNow) + uLook.z;
      float vig = 1.0 - smoothstep(0.18, 0.76, distSq) * activeVignette;
      color *= vig;

      // Cutscene pulse: a coloured flash that lifts the frame, and a vignette that closes in behind it.
      color *= 1.0 - smoothstep(0.05, 0.5, distSq) * min(0.9, uSceneVignette + uPushback * 0.45);
      color += uWash * (0.35 + 0.65 * (1.0 - smoothstep(0.0, 0.5, distSq)));

      // Shadow floor (both tiers, after the vignette so corners keep detail): gain deep shadows to
      // recover texture, plus a small tinted toe so nothing lands on pure black. Fades out by mid-grey.
      float floorLuma = dot(color, LUMA);
      float toeW = 0.012 / (0.012 + floorLuma);
      vec3 toe = mix(vec3(0.0032, 0.0034, 0.0042), vec3(0.0025, 0.0039, 0.0054), isNow);
      color += toe * (toeW * (1.0 + 1.3 * uBlackout));

      // Death camera drop fade to black (0 during alive gameplay).
      color *= (1.0 - clamp(uDeathFade, 0.0, 1.0));

      // Film grain, scaled with brightness so it textures mids without sparkling in the lifted shadows.
      float grainHash = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      float grainAmp = mix(1.0, 0.45, uLowQuality);
      color += grainHash * grainAmp * (0.0016 + 0.09 * min(dot(color, LUMA), 0.09)) * (1.0 - clamp(uDeathFade, 0.0, 1.0));

      gl_FragColor = vec4(max(color, 0.0), alpha);
    }
  `,
};

/**
 * Builds the EffectComposer post-processing stack defined in PLAN.md section 5:
 *   RenderPass -> (EraGhostPass) -> HalfResGTAOPass -> ViewmodelPass -> UnrealBloomPass ->
 *   GradePass -> OutputPass (AgX) -> SMAAPass
 */
export function createPostStack({
  renderer,
  scene,
  camera,
  vmScene,
  vmCamera,
  settings,
  width = window.innerWidth,
  height = window.innerHeight,
}) {
  const BASE_EXPOSURE = 1.14;
  let exposureMultiplier = 1.0;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = BASE_EXPOSURE;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const pixelRatio = Math.min(window.devicePixelRatio || 1, settings.getMaxPixelRatio());
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);

  const renderTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(width * pixelRatio)),
    Math.max(1, Math.floor(height * pixelRatio)),
    {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
    }
  );
  renderTarget.texture.name = 'SecondHand.HDR';
  renderTarget.depthTexture = new THREE.DepthTexture(renderTarget.width, renderTarget.height); // the ghost of the other era reads it

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);

  // 1. World scene render pass
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // 1b. The other era over it: loadGhost puts its pass here, and it only runs while something shows it

  // 2. Half-res GTAO on world geometry only
  const gtaoPass = new HalfResGTAOPass(scene, camera, width * pixelRatio, height * pixelRatio);
  composer.addPass(gtaoPass);

  // 3. Viewmodel pass: depth clear + render into HDR buffer
  const viewmodelPass = new ViewmodelPass(vmScene, vmCamera);
  composer.addPass(viewmodelPass);

  // 4. Half-resolution selective HDR bloom (tuned per timeline in setTimeline: crisp THEN, moody glowing NOW)
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
    0.24,
    0.48,
    1.48
  );
  composer.addPass(bloomPass);

  // 5. Split-tone grade + shift surge shockwave/ticks/edge-tint/CA + very subtle vignette
  const gradePass = new ShaderPass(GradeShader);
  gradePass.uniforms.uAspect.value = width / Math.max(1, height);
  composer.addPass(gradePass);

  // 6. Tone mapping (AgX) + linear-to-sRGB output conversion
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  // 7. Clean anti-aliasing on tone-mapped LDR (High tier only)
  const smaaPass = new SMAAPass();
  composer.addPass(smaaPass);

  // Per-pass timing telemetry and optional performance.mark profiling.
  let profilingEnabled = false;
  const passNames = ['world', 'gtao', 'viewmodel', 'bloom', 'grade', 'output', 'smaa'];
  const passTimings = Object.fromEntries(passNames.map((k) => [k, { lastMs: 0, avgMs: 0, samples: 0 }]));

  function recordPassTiming(key, elapsedMs) {
    const slot = passTimings[key];
    if (!slot) return;
    slot.lastMs = elapsedMs;
    slot.samples += 1;
    const alpha = slot.samples <= 1 ? 1.0 : Math.max(0.08, 1.0 / Math.min(slot.samples, 30));
    slot.avgMs = slot.avgMs + (elapsedMs - slot.avgMs) * alpha;
  }

  function instrumentPass(pass, key) {
    const origRender = pass.render.bind(pass);
    pass.render = function measuredPassRender(...args) {
      const start = performance.now();
      if (profilingEnabled) {
        performance.mark(`sh:pass:${key}:start`);
      }
      origRender(...args);
      const elapsed = performance.now() - start;
      if (profilingEnabled) {
        performance.mark(`sh:pass:${key}:end`);
        performance.measure(`sh:pass:${key}`, `sh:pass:${key}:start`, `sh:pass:${key}:end`);
      }
      recordPassTiming(key, elapsed);
    };
  }

  instrumentPass(renderPass, 'world');
  instrumentPass(gtaoPass, 'gtao');
  instrumentPass(viewmodelPass, 'viewmodel');
  instrumentPass(bloomPass, 'bloom');
  instrumentPass(gradePass, 'grade');
  instrumentPass(outputPass, 'output');
  instrumentPass(smaaPass, 'smaa');

  let currentWidth = width;
  let currentHeight = height;

  // Shift surge GradePass envelope state (0.5 s surge, 0.35 s shockwave + CA, 4 hard tick steps).
  let shiftFxActive = false;
  let shiftFxElapsed = 0;
  let shiftFxFirstFrame = false;
  let exitCaSnapFrames = 0;

  let directRenderPreferred = false;
  let lastFrameUsedDirect = false;

  function applySettings() {
    const isLow = settings.quality === QUALITY_TIERS.LOW;
    const rung = settings.getDynamicRung ? settings.getDynamicRung() : null;
    gtaoPass.enabled = rung ? Boolean(rung.gtao) && !isLow : !isLow;
    bloomPass.enabled = rung ? Boolean(rung.bloom) && !isLow : !isLow;
    smaaPass.enabled = rung ? Boolean(rung.smaa) && !isLow : !isLow;
    directRenderPreferred = rung ? Boolean(rung.directRender) : isLow;
    gradePass.uniforms.uLowQuality.value = isLow || directRenderPreferred ? 1.0 : 0.0;

    const flashScale = settings.state.reducedFlash ? 0.0 : settings.state.flashIntensity;
    gradePass.uniforms.uFlashScale.value = flashScale;
    gradePass.uniforms.uCaScale.value = settings.state.caIntensity;

    const nextRatio = Math.min(window.devicePixelRatio || 1, settings.getMaxPixelRatio());
    if (Math.abs(renderer.getPixelRatio() - nextRatio) > 1e-3) {
      renderer.setPixelRatio(nextRatio);
      composer.setPixelRatio(nextRatio);
      resize(currentWidth, currentHeight);
    }
  }

  function resize(nextWidth, nextHeight) {
    currentWidth = Math.max(1, Math.floor(nextWidth));
    currentHeight = Math.max(1, Math.floor(nextHeight));

    const pr = Math.min(window.devicePixelRatio || 1, settings.getMaxPixelRatio());
    renderer.setPixelRatio(pr);
    renderer.setSize(currentWidth, currentHeight, false);

    composer.setPixelRatio(pr);
    composer.setSize(currentWidth, currentHeight);
    bloomPass.resolution.set(
      Math.max(1, Math.floor(currentWidth * 0.5)),
      Math.max(1, Math.floor(currentHeight * 0.5))
    );
    gradePass.uniforms.uAspect.value = currentWidth / Math.max(1, currentHeight);
  }

  function setExposureMultiplier(mult = 1.0) {
    const next = Math.max(0.25, Math.min(3.0, Number(mult) || 1.0));
    if (next === exposureMultiplier) return;
    exposureMultiplier = next;
    renderer.toneMappingExposure = BASE_EXPOSURE * exposureMultiplier;
  }

  /**
   * Cutscene and set piece pulse: `color` (THREE.Color, linear) added over the frame, extra bloom and a
   * tighter vignette. Scaled by the flash settings, so Reduced flash turns the wash off.
   */
  let bloomBase = 0.28;
  function setScenePulse(color, { bloom = 0, vignette = 0 } = {}) {
    const scale = gradePass.uniforms.uFlashScale.value;
    if (color) gradePass.uniforms.uWash.value.copy(color).multiplyScalar(scale);
    else gradePass.uniforms.uWash.value.setRGB(0, 0, 0);
    gradePass.uniforms.uSceneVignette.value = Math.max(0, Math.min(0.9, vignette));
    bloomPass.strength = bloomBase + bloom * Math.max(0.25, scale);
  }

  /**
   * A level's own grade, bloom and ambient occlusion: { ao: { radius, scale, blend }, now, then }. Uniforms
   * only, so nothing recompiles. Without one, or for what it leaves out, the defaults hold.
   */
  let look = null;
  function setLook(next = null) {
    look = next;
    gtaoPass.blendIntensity = look?.ao?.blend ?? AO_DEFAULT.blend;
    gtaoPass.updateGtaoMaterial({ radius: look?.ao?.radius ?? AO_DEFAULT.radius, scale: look?.ao?.scale ?? AO_DEFAULT.scale });
    setTimeline(gradePass.uniforms.uTimeline.value);
  }

  /** 2650 pushing back on hurried shifts (world/shiftBleed.js). Follows the flash setting. */
  let pushTick = 0;
  function setPushback(level) {
    const next = Math.min(1, level) * Math.min(1, gradePass.uniforms.uFlashScale.value);
    gradePass.uniforms.uPushback.value = next;
    if (next > 0 && pushTick++ % 3 === 0) gradePass.uniforms.uPushSeed.value = Math.random(); // slices hold for 3 frames
  }

  /** The ghost of `era` at `amount`; `dual` (0..1) splits the grade between the eras and opens the view by 3 degrees. */
  let widen = 0;
  let ghostPass = null;
  let ghostLoad = null;
  let ghostWarm = false;
  const ghost = { amount: 0, era: 0 };
  function setGhost(amount, era, dual = 0) {
    if (amount > 0 !== ghost.amount > 0) resetTemporalHistory();
    Object.assign(ghost, { amount, era });
    ghostPass?.set(ghost);
    gradePass.uniforms.uDual.value = dual;
    widen = dual;
  }

  function loadGhost() {
    ghostLoad ??= import('./eraGhostPass.js')
      .then(({ createEraGhostPass }) => {
        ghostPass = createEraGhostPass(scene, camera, settings);
        ghostPass.set(ghost);
        composer.insertPass(ghostPass, 1);
        if (ghostWarm) ghostPass.compile(renderer);
      })
      .catch((error) => console.warn('[ghost] failed to load', error));
    return ghostLoad;
  }
  /** Compiles the ghost now, or the moment it arrives. */
  function warmGhost() {
    ghostWarm = true;
    ghostPass?.compile(renderer);
  }

  function setTimeline(timeline) {
    const t = timeline >= 0.5 ? 1.0 : 0.0;
    gradePass.uniforms.uTimeline.value = t;
    const accent = t >= 0.5 ? NOW_ACCENT : THEN_ACCENT;
    gradePass.uniforms.uFlashColor.value.copy(accent);
    gradePass.uniforms.uSweepColor.value.copy(accent);
    // Timeline-calibrated bloom: NOW lets emissive screens, beacons, sodium lamps, cyan LEDs & embers glow richly;
    // THEN keeps sunlit coastal stonework & foliage sharp with only sun corona & specular highlights blooming.
    if (t >= 0.5) {
      bloomBase = 0.28;
      bloomPass.radius = 0.52;
      bloomPass.threshold = 1.22;
    } else {
      bloomBase = 0.18;
      bloomPass.radius = 0.5;
      bloomPass.threshold = 1.58;
    }
    const own = t >= 0.5 ? look?.now : look?.then;
    if (own?.bloom) bloomBase = own.bloom;
    if (own?.bloomThreshold) bloomPass.threshold = own.bloomThreshold;
    gradePass.uniforms.uLook.value.set(own?.contrast ?? 0, own?.split ?? 0, own?.vignette ?? 0, own?.gain ?? 0);
    bloomPass.strength = bloomBase;
  }

  function setLowHealth(amount) {
    gradePass.uniforms.uLowHealth.value = Math.max(0, Math.min(1, Number(amount) || 0));
  }

  function setDeathFade(amount) {
    gradePass.uniforms.uDeathFade.value = Math.max(0, Math.min(1, Number(amount) || 0));
  }

  /**
   * Fires the 0.5 s GradePass shift surge channels (U13):
   * - Hard-cut split tone + arrival gold/teal edge accent (peak 0.12 at edges only)
   * - Radial shockwave ring expanding 0 -> 1 over 0.35 s (refraction on High, CA-only on Low)
   * - Chromatic aberration spike following the ring
   * - 12 edge clock ticks flicking clockwise in 4 hard steps over 0.5 s
   */
  function triggerShiftEffects(toTimeline) {
    setTimeline(toTimeline);
    shiftFxActive = true;
    shiftFxElapsed = 0;
    shiftFxFirstFrame = true;
    exitCaSnapFrames = 0;

    const caPeak = settings.state.reducedFlash ? REDUCED_FLASH_CA_PEAK : SHIFT_CA_PEAK;

    gradePass.uniforms.uFlash.value = SHIFT_EDGE_TINT_PEAK;
    gradePass.uniforms.uSweepProgress.value = 0.06;
    gradePass.uniforms.uSweepIntensity.value = SHIFT_SWEEP_PEAK;
    gradePass.uniforms.uShockwaveProgress.value = 0.0;
    gradePass.uniforms.uShockwaveStrength.value = 1.0;
    gradePass.uniforms.uSurgeProgress.value = 0.0;
    gradePass.uniforms.uSurgeIntensity.value = 1.0;
    gradePass.uniforms.uTickStep.value = (Math.PI * 2) / 48.0; // Step 1 of 4
    gradePass.uniforms.uTickStepDecay.value = 1.0;
    gradePass.uniforms.uChromaticFringe.value = caPeak;
  }

  /**
   * Snaps the clock ticks cleanly to rest and fires a crisp 1-frame CA snap
   * when the 0.5 s shift surge ends (or a softer micro-snap when lockout clears).
   */
  function triggerExitCue(isFullSurgeEnd = true) {
    const snapCa = settings.state.reducedFlash
      ? REDUCED_FLASH_CA_PEAK * 0.65
      : isFullSurgeEnd
        ? EXIT_CA_SNAP
        : LOCKOUT_CA_SNAP;
    if (isFullSurgeEnd) {
      shiftFxActive = false;
      gradePass.uniforms.uFlash.value = 0.0;
      gradePass.uniforms.uSweepProgress.value = 0.0;
      gradePass.uniforms.uSweepIntensity.value = 0.0;
      gradePass.uniforms.uShockwaveProgress.value = 0.0;
      gradePass.uniforms.uShockwaveStrength.value = 0.0;
      gradePass.uniforms.uSurgeProgress.value = 0.0;
      gradePass.uniforms.uSurgeIntensity.value = 0.0;
      gradePass.uniforms.uTickStep.value = 0.0;
      gradePass.uniforms.uTickStepDecay.value = 0.0;
    }
    gradePass.uniforms.uChromaticFringe.value = snapCa;
    exitCaSnapFrames = 1;
  }

  /**
   * Advances GradePass shift surge envelopes by real `dt` seconds.
   * Preserves the full frame-0 arrival state on the exact shift frame itself.
   */
  function tickEffects(dt) {
    warming = false;
    if (!shiftFxActive) {
      if (exitCaSnapFrames > 0 && dt > 0) {
        exitCaSnapFrames -= 1;
        if (exitCaSnapFrames <= 0) {
          gradePass.uniforms.uChromaticFringe.value = BASE_CA;
        }
      }
      return;
    }

    if (shiftFxFirstFrame) {
      shiftFxFirstFrame = false;
      return;
    }

    if (dt <= 0) return;
    shiftFxElapsed += dt;

    // 1. Edge-only destination tint: 0.12 -> 0 over 0.28 s.
    if (shiftFxElapsed < SHIFT_EDGE_TINT_DURATION) {
      const u = 1.0 - shiftFxElapsed / SHIFT_EDGE_TINT_DURATION;
      gradePass.uniforms.uFlash.value = SHIFT_EDGE_TINT_PEAK * u * u;
    } else {
      gradePass.uniforms.uFlash.value = 0.0;
    }

    // 2. Perimeter sweep accent: 0.06 -> 1.18 over 0.16 s.
    if (shiftFxElapsed < SHIFT_SWEEP_DURATION) {
      const p = shiftFxElapsed / SHIFT_SWEEP_DURATION;
      gradePass.uniforms.uSweepProgress.value = 0.06 + p * 1.12;
      const tailFade = p > 0.7 ? 1.0 - (p - 0.7) / 0.3 : 1.0;
      gradePass.uniforms.uSweepIntensity.value = SHIFT_SWEEP_PEAK * Math.max(0, tailFade);
    } else {
      gradePass.uniforms.uSweepProgress.value = 0.0;
      gradePass.uniforms.uSweepIntensity.value = 0.0;
    }

    // 3. Radial shockwave ring: progress 0 -> 1 over 0.35 s, fast attack + smooth fade.
    if (shiftFxElapsed < SHIFT_SHOCKWAVE_DURATION) {
      const p = shiftFxElapsed / SHIFT_SHOCKWAVE_DURATION;
      // Ease-out radial expansion so the shockwave bursts outward briskly then glides past corners.
      const easedP = 1.0 - (1.0 - p) * (1.0 - p);
      gradePass.uniforms.uShockwaveProgress.value = easedP;
      const strength = Math.pow(Math.max(0.0, 1.0 - p), 1.15);
      gradePass.uniforms.uShockwaveStrength.value = strength;
    } else {
      gradePass.uniforms.uShockwaveProgress.value = 1.0;
      gradePass.uniforms.uShockwaveStrength.value = 0.0;
    }

    // 4. Edge chromatic fringe spike following the ring over 0.35 s (0 at rest).
    if (exitCaSnapFrames > 0) {
      exitCaSnapFrames -= 1;
    } else {
      const caPeak = settings.state.reducedFlash ? REDUCED_FLASH_CA_PEAK : SHIFT_CA_PEAK;
      if (shiftFxElapsed < SHIFT_CA_DURATION) {
        const u = 1.0 - shiftFxElapsed / SHIFT_CA_DURATION;
        gradePass.uniforms.uChromaticFringe.value = caPeak * Math.pow(u, 1.4);
      } else {
        gradePass.uniforms.uChromaticFringe.value = BASE_CA;
      }
    }

    // 5. 12 screen-edge clock ticks flicking clockwise in 4 hard mechanical steps over 0.5 s.
    if (shiftFxElapsed < SHIFT_SURGE_DURATION) {
      const surgeNorm = shiftFxElapsed / SHIFT_SURGE_DURATION;
      const stepFloat = surgeNorm * 4.0;
      const stepIndex = Math.min(3, Math.floor(stepFloat));
      const stepLocal = stepFloat - stepIndex; // 0..1 within current hard step
      gradePass.uniforms.uSurgeProgress.value = surgeNorm;
      gradePass.uniforms.uTickStep.value = ((stepIndex + 1) * (Math.PI * 2)) / 48.0;
      gradePass.uniforms.uTickStepDecay.value = Math.max(0.0, 1.0 - stepLocal * 2.4);
      const fadeOut = surgeNorm > 0.8 ? 1.0 - (surgeNorm - 0.8) / 0.2 : 1.0;
      gradePass.uniforms.uSurgeIntensity.value = Math.max(0.0, fadeOut);
    } else {
      shiftFxActive = false;
      gradePass.uniforms.uFlash.value = 0.0;
      gradePass.uniforms.uSweepProgress.value = 0.0;
      gradePass.uniforms.uSweepIntensity.value = 0.0;
      gradePass.uniforms.uShockwaveProgress.value = 0.0;
      gradePass.uniforms.uShockwaveStrength.value = 0.0;
      gradePass.uniforms.uSurgeProgress.value = 0.0;
      gradePass.uniforms.uSurgeIntensity.value = 0.0;
      gradePass.uniforms.uTickStep.value = 0.0;
      gradePass.uniforms.uTickStepDecay.value = 0.0;
      if (exitCaSnapFrames <= 0) {
        gradePass.uniforms.uChromaticFringe.value = BASE_CA;
      }
    }
  }

  function getShiftFxState() {
    return {
      active: shiftFxActive,
      elapsed: Number(shiftFxElapsed.toFixed(4)),
      flash: Number(gradePass.uniforms.uFlash.value.toFixed(4)),
      sweepProgress: Number(gradePass.uniforms.uSweepProgress.value.toFixed(4)),
      sweepIntensity: Number(gradePass.uniforms.uSweepIntensity.value.toFixed(4)),
      shockwaveProgress: Number(gradePass.uniforms.uShockwaveProgress.value.toFixed(4)),
      shockwaveStrength: Number(gradePass.uniforms.uShockwaveStrength.value.toFixed(4)),
      surgeProgress: Number(gradePass.uniforms.uSurgeProgress.value.toFixed(4)),
      surgeIntensity: Number(gradePass.uniforms.uSurgeIntensity.value.toFixed(4)),
      tickStep: Number(gradePass.uniforms.uTickStep.value.toFixed(4)),
      chromaticFringe: Number(gradePass.uniforms.uChromaticFringe.value.toFixed(5)),
      baseChromaticFringe: BASE_CA,
      exitCaSnapActive: exitCaSnapFrames > 0,
      pushback: Number(gradePass.uniforms.uPushback.value.toFixed(4)),
      lowQuality: gradePass.uniforms.uLowQuality.value > 0.5,
    };
  }

  /**
   * Clears AO intermediate targets so a timeline shift never bleeds
   * previous-timeline occlusion across the hard cut.
   */
  function resetTemporalHistory() {
    if (!gtaoPass.enabled) return;
    const prevTarget = renderer.getRenderTarget();
    renderer.getClearColor(_scratchClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    renderer.setClearColor(0xffffff, 1.0);
    renderer.setRenderTarget(gtaoPass.gtaoRenderTarget);
    renderer.clear(true, false, false);
    renderer.setRenderTarget(gtaoPass.pdRenderTarget);
    renderer.clear(true, false, false);

    renderer.setClearColor(_scratchClearColor, prevClearAlpha);
    renderer.setRenderTarget(prevTarget);
  }

  function setProfiling(enabled) {
    profilingEnabled = Boolean(enabled);
    if (profilingEnabled) {
      for (const k of passNames) {
        passTimings[k].lastMs = 0;
        passTimings[k].avgMs = 0;
        passTimings[k].samples = 0;
      }
    }
    return profilingEnabled;
  }

  function getPassTimings() {
    const out = {};
    for (const k of passNames) {
      const enabled =
        k === 'gtao'
          ? gtaoPass.enabled
          : k === 'bloom'
            ? bloomPass.enabled
            : k === 'smaa'
              ? smaaPass.enabled
              : true;
      out[k] = {
        enabled,
        lastMs: Number(passTimings[k].lastMs.toFixed(3)),
        avgMs: Number(passTimings[k].avgMs.toFixed(3)),
      };
    }
    return out;
  }

  function needsPostEffects() {
    return (
      shiftFxActive ||
      exitCaSnapFrames > 0 ||
      gradePass.uniforms.uLowHealth.value > 0.005 ||
      gradePass.uniforms.uDeathFade.value > 0.005 ||
      gradePass.uniforms.uFlash.value > 0.005 ||
      gradePass.uniforms.uSceneVignette.value > 0.005 ||
      gradePass.uniforms.uPushback.value > 0.005 ||
      gradePass.uniforms.uWash.value.r + gradePass.uniforms.uWash.value.g + gradePass.uniforms.uWash.value.b > 0.005 ||
      gradePass.uniforms.uSurgeIntensity.value > 0.005 ||
      ghost.amount > 0
    );
  }

  // Until the game loop starts, the boot is warming shaders. On Low, frames are drawn straight to the canvas but
  // a shift runs the full composer, and three builds another set of programs for that: draw both ways, or the
  // first shift in each level compiles them.
  let warming = true;

  function renderDirect() {
    const prevAutoClear = renderer.autoClear;
    const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;

    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    renderer.render(scene, camera);

    if (vmScene && vmCamera && vmScene.children.length > 0) {
      renderer.autoClear = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.clearDepth();
      vmCamera.updateMatrixWorld();
      renderer.render(vmScene, vmCamera);
      renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
    }

    renderer.autoClear = prevAutoClear;
  }

  function render(dt) {
    if (widen <= 0) {
      renderFrame(dt);
      return;
    }
    const { fov } = camera;
    const across = Math.atan(Math.tan((fov * Math.PI) / 360) * camera.aspect);
    camera.fov = (Math.atan(Math.tan(across + (DUAL_FOV_DEG * widen * Math.PI) / 360) / camera.aspect) * 360) / Math.PI;
    camera.updateProjectionMatrix();
    renderFrame(dt);
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  function renderFrame(dt) {
    renderer.info.reset();
    gradePass.uniforms.uBlackout.value = blackoutLevel.value;
    if (warming && directRenderPreferred) composer.render(dt);
    if (directRenderPreferred && !needsPostEffects()) {
      lastFrameUsedDirect = true;
      renderDirect();
      return;
    }
    lastFrameUsedDirect = false;
    composer.render(dt);
  }

  function dispose() {
    renderPass.dispose?.();
    ghostPass?.dispose();
    gtaoPass.dispose();
    viewmodelPass.dispose?.();
    bloomPass.dispose();
    gradePass.dispose();
    outputPass.dispose();
    smaaPass.dispose();
    composer.dispose();
    renderTarget.dispose();
  }

  applySettings();
  const unsubscribe = settings.onChange(() => applySettings());

  const api = {
    composer,
    passes: {
      renderPass,
      gtaoPass,
      viewmodelPass,
      bloomPass,
      gradePass,
      outputPass,
      smaaPass,
    },
    uniforms: gradePass.uniforms,
    resize,
    setExposureMultiplier,
    setTimeline,
    setLowHealth,
    setDeathFade,
    setPushback,
    setScenePulse,
    setLook,
    setGhost,
    loadGhost,
    warmGhost,
    triggerShiftEffects,
    triggerExitCue,
    tickEffects,
    getShiftFxState,
    resetTemporalHistory,
    applySettings,
    setProfiling,
    getPassTimings,
    isDirectRenderActive() {
      return lastFrameUsedDirect || directRenderPreferred;
    },
    render,
    dispose() {
      unsubscribe();
      dispose();
    },
  };
  return api;
}
