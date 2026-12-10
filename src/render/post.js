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

const THEN_ACCENT = new THREE.Color('#f4b942');
const NOW_ACCENT = new THREE.Color('#46d8d2');

const BASE_CA = 0.0024;
const SHIFT_FLASH_PEAK = 0.12;
const SHIFT_FLASH_DURATION = 0.09; // 90 ms decay
const SHIFT_SWEEP_PEAK = 0.48;
const SHIFT_SWEEP_DURATION = 0.12; // 120 ms clockwise edge sweep
const SHIFT_CA_DURATION = 0.12; // 120 ms x4 edge CA spike
const SHIFT_CA_MULTIPLIER = 4.0;
const REDUCED_FLASH_CA_MULTIPLIER = 1.5;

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
    this.blendIntensity = 0.85;
    this.updateGtaoMaterial({
      radius: 0.45,
      distanceExponent: 1.4,
      thickness: 1.0,
      scale: 1.0,
      samples: 12,
      distanceFallOff: 1.0,
      screenSpaceRadius: false,
    });
    this.updatePdMaterial({
      lumaPhi: 10.0,
      depthPhi: 2.0,
      normalPhi: 3.0,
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
 * HDR color grade shader:
 * - Hard-cut THEN (0) / NOW (1) split-tone
 * - Shift arrival flash (<= 0.25, scaled by photosensitivity settings)
 * - Clockwise screen-edge shift sweep in THEN gold / NOW teal
 * - Radial edge chromatic fringe
 * - Subtle edge vignette
 */
const GradeShader = {
  name: 'SecondHandGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uTimeline: { value: 0.0 },
    uFlash: { value: 0.0 },
    uFlashColor: { value: THEN_ACCENT.clone() },
    uSweepProgress: { value: 0.0 },
    uSweepIntensity: { value: 0.0 },
    uSweepColor: { value: THEN_ACCENT.clone() },
    uChromaticFringe: { value: BASE_CA },
    uVignette: { value: 0.24 },
    uFlashScale: { value: 1.0 },
    uCaScale: { value: 1.0 },
    uLowHealth: { value: 0.0 },
    uDeathFade: { value: 0.0 },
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
    uniform float uFlash;
    uniform vec3 uFlashColor;
    uniform float uSweepProgress;
    uniform float uSweepIntensity;
    uniform vec3 uSweepColor;
    uniform float uChromaticFringe;
    uniform float uVignette;
    uniform float uFlashScale;
    uniform float uCaScale;
    uniform float uLowHealth;
    uniform float uDeathFade;

    varying vec2 vUv;

    const float TWO_PI = 6.28318530718;

    void main() {
      vec2 centered = vUv - 0.5;
      float distSq = dot(centered, centered);

      // Edge-weighted radial chromatic fringe (spikes on shift in U4).
      vec2 caOffset = centered * distSq * (uChromaticFringe * uCaScale);
      float r = texture2D(tDiffuse, clamp(vUv + caOffset, 0.0, 1.0)).r;
      vec4 centerSample = texture2D(tDiffuse, vUv);
      float g = centerSample.g;
      float b = texture2D(tDiffuse, clamp(vUv - caOffset, 0.0, 1.0)).b;
      vec3 color = vec3(r, g, b);

      // Hard-cut THEN (0.0) vs NOW (1.0) split-tone in HDR linear space.
      float isNow = step(0.5, uTimeline);
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float hiMask = smoothstep(0.08, 0.85, luma);

      // THEN: sunlit autumn warmth in highlights, cool green-slate shadow balance.
      vec3 thenTint = mix(vec3(0.95, 1.00, 0.98), vec3(1.07, 1.01, 0.91), hiMask);
      // NOW: cool concrete/steel shadows, desaturated industrial highlights.
      vec3 nowTint = mix(vec3(0.89, 0.96, 1.06), vec3(0.96, 1.00, 1.03), hiMask);
      color *= mix(thenTint, nowTint, isNow);

      // Trim saturation slightly in NOW and softly desaturate at low health (no heartbeat pulse).
      float nowDesat = mix(0.0, 0.14, isNow);
      float lowHealthDesat = clamp(uLowHealth, 0.0, 1.0) * 0.30;
      float gradedLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(color, vec3(gradedLuma), clamp(nowDesat + lowHealthDesat, 0.0, 0.44));

      // Clockwise screen-edge sweep (thin perimeter accent, 360 deg over 120 ms).
      if (uSweepIntensity > 0.001) {
        float angle = atan(centered.x, centered.y); // 0 at top, clockwise positive
        float cwNorm = fract(angle / TWO_PI);
        float headDist = uSweepProgress - cwNorm;
        float trailLen = 0.24;
        float inArc = step(0.0, headDist) * step(headDist, trailLen);
        float arcTail = smoothstep(trailLen, 0.0, headDist) * inArc;
        float arcHead = smoothstep(0.035, 0.0, headDist) * inArc;
        float edgeDist = max(abs(centered.x), abs(centered.y)) * 2.0;
        float borderMask = smoothstep(0.94, 0.995, edgeDist);
        float outerRim = smoothstep(0.975, 0.998, edgeDist);
        float sweepMask = arcTail * borderMask * 0.42 + arcHead * (borderMask * 0.35 + outerRim * 0.65);
        float sweepGain = max(uFlashScale, 0.35);
        color += uSweepColor * (sweepMask * uSweepIntensity * sweepGain);
      }

      // Subtle arrival flash scaled by photosensitivity setting.
      float flashAmount = clamp(uFlash, 0.0, 0.15) * uFlashScale;
      color += uFlashColor * flashAmount;

      // Subtle vignette grounding frame corners.
      float vig = 1.0 - smoothstep(0.18, 0.72, distSq) * uVignette;
      color *= vig;

      // Death camera drop fade to black (0 during alive gameplay).
      color *= (1.0 - clamp(uDeathFade, 0.0, 1.0));

      gl_FragColor = vec4(max(color, 0.0), centerSample.a);
    }
  `,
};

/**
 * Builds the EffectComposer post-processing stack defined in PLAN.md section 5:
 *   RenderPass -> HalfResGTAOPass -> ViewmodelPass -> UnrealBloomPass ->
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
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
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

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);

  // 1. World scene render pass
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // 2. Half-res GTAO on world geometry only
  const gtaoPass = new HalfResGTAOPass(scene, camera, width * pixelRatio, height * pixelRatio);
  composer.addPass(gtaoPass);

  // 3. Viewmodel pass: depth clear + render into HDR buffer
  const viewmodelPass = new ViewmodelPass(vmScene, vmCamera);
  composer.addPass(viewmodelPass);

  // 4. Bloom on HDR highlights, muzzle flash, emissive dial/LEDs
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
    0.35, // strength
    0.4, // radius
    1.05 // threshold
  );
  composer.addPass(bloomPass);

  // 5. Split-tone grade + shift flash/sweep/CA + vignette
  const gradePass = new ShaderPass(GradeShader);
  composer.addPass(gradePass);

  // 6. Tone mapping (AgX) + linear-to-sRGB output conversion
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  // 7. Clean anti-aliasing on tone-mapped LDR
  const smaaPass = new SMAAPass();
  composer.addPass(smaaPass);

  let currentWidth = width;
  let currentHeight = height;

  // Shift arrival GradePass envelope state (flash 90 ms, sweep 120 ms, CA x4 120 ms).
  let shiftFxActive = false;
  let shiftFxElapsed = 0;
  let shiftFxFirstFrame = false;

  function applySettings() {
    const isLow = settings.quality === QUALITY_TIERS.LOW;
    gtaoPass.enabled = !isLow;
    smaaPass.enabled = !isLow;

    const flashScale = settings.state.reducedFlash ? 0.0 : settings.state.flashIntensity;
    gradePass.uniforms.uFlashScale.value = flashScale;
    gradePass.uniforms.uCaScale.value = settings.state.caIntensity;

    const nextRatio = Math.min(window.devicePixelRatio || 1, settings.getMaxPixelRatio());
    if (renderer.getPixelRatio() !== nextRatio) {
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
    bloomPass.resolution.set(currentWidth, currentHeight);
  }

  function setTimeline(timeline) {
    const t = timeline >= 0.5 ? 1.0 : 0.0;
    gradePass.uniforms.uTimeline.value = t;
    const accent = t >= 0.5 ? NOW_ACCENT : THEN_ACCENT;
    gradePass.uniforms.uFlashColor.value.copy(accent);
    gradePass.uniforms.uSweepColor.value.copy(accent);
  }

  function setLowHealth(amount) {
    gradePass.uniforms.uLowHealth.value = Math.max(0, Math.min(1, Number(amount) || 0));
  }

  function setDeathFade(amount) {
    gradePass.uniforms.uDeathFade.value = Math.max(0, Math.min(1, Number(amount) || 0));
  }

  /**
   * Fires the GradePass shift arrival channels (campaign 4.2 & 13.3):
   * - Hard-cut split tone + arrival gold/teal accent
   * - 1-frame flash <= 0.25 decaying over 90 ms
   * - 120 ms clockwise screen-edge sweep
   * - x4 edge chromatic fringe spike decaying over 120 ms
   */
  function triggerShiftEffects(toTimeline) {
    setTimeline(toTimeline);
    shiftFxActive = true;
    shiftFxElapsed = 0;
    shiftFxFirstFrame = true;

    const caMult = settings.state.reducedFlash
      ? REDUCED_FLASH_CA_MULTIPLIER
      : SHIFT_CA_MULTIPLIER;

    gradePass.uniforms.uFlash.value = SHIFT_FLASH_PEAK;
    gradePass.uniforms.uSweepProgress.value = 0.06;
    gradePass.uniforms.uSweepIntensity.value = SHIFT_SWEEP_PEAK;
    gradePass.uniforms.uChromaticFringe.value = BASE_CA * caMult;
  }

  /**
   * Advances GradePass shift arrival envelopes by `dt` seconds.
   * Preserves the full 1-frame peak on the shift arrival frame itself.
   */
  function tickEffects(dt) {
    if (!shiftFxActive) return;

    if (shiftFxFirstFrame) {
      shiftFxFirstFrame = false;
      return;
    }

    if (dt <= 0) return;
    shiftFxElapsed += dt;

    // 1. Flash: SHIFT_FLASH_PEAK -> 0 over 90 ms.
    if (shiftFxElapsed < SHIFT_FLASH_DURATION) {
      const u = 1.0 - shiftFxElapsed / SHIFT_FLASH_DURATION;
      gradePass.uniforms.uFlash.value = SHIFT_FLASH_PEAK * u * u;
    } else {
      gradePass.uniforms.uFlash.value = 0.0;
    }

    // 2. Clockwise edge sweep: 0 -> 1.18 over 120 ms so the arc clears cleanly past 12 o'clock.
    if (shiftFxElapsed < SHIFT_SWEEP_DURATION) {
      const p = shiftFxElapsed / SHIFT_SWEEP_DURATION;
      gradePass.uniforms.uSweepProgress.value = 0.06 + p * 1.12;
      const tailFade = p > 0.72 ? 1.0 - (p - 0.72) / 0.28 : 1.0;
      gradePass.uniforms.uSweepIntensity.value = SHIFT_SWEEP_PEAK * Math.max(0, tailFade);
    } else {
      gradePass.uniforms.uSweepProgress.value = 0.0;
      gradePass.uniforms.uSweepIntensity.value = 0.0;
    }

    // 3. Edge chromatic fringe spike: x4 -> x1 over 120 ms.
    const caMult = settings.state.reducedFlash
      ? REDUCED_FLASH_CA_MULTIPLIER
      : SHIFT_CA_MULTIPLIER;
    if (shiftFxElapsed < SHIFT_CA_DURATION) {
      const u = 1.0 - shiftFxElapsed / SHIFT_CA_DURATION;
      gradePass.uniforms.uChromaticFringe.value =
        BASE_CA * (1.0 + (caMult - 1.0) * Math.pow(u, 1.5));
    } else {
      gradePass.uniforms.uChromaticFringe.value = BASE_CA;
    }

    const maxDuration = Math.max(SHIFT_FLASH_DURATION, SHIFT_SWEEP_DURATION, SHIFT_CA_DURATION);
    if (shiftFxElapsed >= maxDuration) {
      shiftFxActive = false;
      gradePass.uniforms.uFlash.value = 0.0;
      gradePass.uniforms.uSweepProgress.value = 0.0;
      gradePass.uniforms.uSweepIntensity.value = 0.0;
      gradePass.uniforms.uChromaticFringe.value = BASE_CA;
    }
  }

  function getShiftFxState() {
    return {
      active: shiftFxActive,
      elapsed: Number(shiftFxElapsed.toFixed(4)),
      flash: Number(gradePass.uniforms.uFlash.value.toFixed(4)),
      sweepProgress: Number(gradePass.uniforms.uSweepProgress.value.toFixed(4)),
      sweepIntensity: Number(gradePass.uniforms.uSweepIntensity.value.toFixed(4)),
      chromaticFringe: Number(gradePass.uniforms.uChromaticFringe.value.toFixed(5)),
      baseChromaticFringe: BASE_CA,
    };
  }

  /**
   * Clears AO intermediate targets so a timeline shift never bleeds
   * previous-timeline occlusion across the hard cut.
   */
  function resetTemporalHistory() {
    if (!gtaoPass.enabled) return;
    const prevTarget = renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    renderer.setClearColor(0xffffff, 1.0);
    renderer.setRenderTarget(gtaoPass.gtaoRenderTarget);
    renderer.clear(true, false, false);
    renderer.setRenderTarget(gtaoPass.pdRenderTarget);
    renderer.clear(true, false, false);

    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.setRenderTarget(prevTarget);
  }

  function render(dt) {
    renderer.info.reset();
    composer.render(dt);
  }

  function dispose() {
    renderPass.dispose?.();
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

  return {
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
    setTimeline,
    setLowHealth,
    setDeathFade,
    triggerShiftEffects,
    tickEffects,
    getShiftFxState,
    resetTemporalHistory,
    applySettings,
    render,
    dispose() {
      unsubscribe();
      dispose();
    },
  };
}
