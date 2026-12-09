/**
 * Installs the `window.__sh` inspection and deterministic automation hook.
 * Later units (U2-U8) register real shift, movement, combat, and Escapement
 * handlers onto this surface without breaking earlier callers.
 */
export function createDebugHook({
  renderer,
  post,
  loop,
  settings,
  state,
  onTimelineChange,
  onQualityChange,
}) {
  const api = {
    version: '0.1.0-u1',

    get ready() {
      return state.ready;
    },

    get timeline() {
      return state.timeline;
    },

    get quality() {
      return settings.quality;
    },

    get testMode() {
      return state.testMode;
    },

    get pointerLocked() {
      return state.pointerLocked;
    },

    getState() {
      return {
        ready: state.ready,
        timeline: state.timeline,
        timelineLabel: state.timeline === 0 ? 'THEN' : 'NOW',
        quality: settings.quality,
        testMode: state.testMode,
        pointerLocked: state.pointerLocked,
        warmup: state.warmup,
        settings: settings.snapshot(),
        telemetry: loop.getTelemetry(),
        render: api.getRenderInfo(),
      };
    },

    getRenderInfo() {
      const info = renderer.info;
      return {
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs ? info.programs.length : 0,
        pixelRatio: renderer.getPixelRatio(),
        gtaoEnabled: post.passes.gtaoPass.enabled,
        smaaEnabled: post.passes.smaaPass.enabled,
      };
    },

    setTimeline(timeline) {
      const next = timeline === 1 || timeline === 'NOW' ? 1 : 0;
      state.timeline = next;
      post.setTimeline(next);
      post.resetTemporalHistory();
      if (onTimelineChange) onTimelineChange(next);
      return next;
    },

    setQuality(tier) {
      const next = settings.setQuality(tier);
      if (onQualityChange) onQualityChange(next);
      return next;
    },

    setGradeUniforms(partial = {}) {
      const uniforms = post.uniforms;
      for (const [key, value] of Object.entries(partial)) {
        if (uniforms[key] !== undefined) {
          uniforms[key].value = value;
        }
      }
      return true;
    },

    // Stubs wired by upcoming units (U4 shift, U6 Escapement, U7 combat).
    shift() {
      return { ok: false, stub: true, reason: 'Shift system lands in U4' };
    },

    fire() {
      return { ok: false, stub: true, reason: 'Weapon combat lands in U7' };
    },

    reload() {
      return { ok: false, stub: true, reason: 'Weapon reload lands in U7' };
    },

    inspectEscapement() {
      return { ok: false, stub: true, reason: 'Escapement viewmodel lands in U6' };
    },
  };

  window.__sh = api;
  return api;
}
