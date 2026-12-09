import * as THREE from 'three';

/**
 * Installs the `window.__sh` inspection and deterministic automation hook.
 * Later units (U3-U8) register real timeline, shift, combat, and Escapement
 * handlers onto this surface without breaking earlier callers.
 */
export function createDebugHook({
  renderer,
  post,
  loop,
  settings,
  state,
  player,
  cameraRig,
  getCollision,
  simulate,
  onTimelineChange,
  onQualityChange,
}) {
  function getPlayerSnapshot() {
    if (!player) return null;
    const pState = player.getState();
    const cState = cameraRig ? cameraRig.getState() : null;
    return cState ? { ...pState, ...cState } : pState;
  }

  const api = {
    version: '0.2.0-u2',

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

    get player() {
      return getPlayerSnapshot();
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
        player: getPlayerSnapshot(),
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

    /**
     * Teleport player to (x, y, z) with optional (yaw, pitch) radians,
     * snapping the camera rig and re-rendering one frame.
     */
    teleport(x, y, z, yaw = null, pitch = null) {
      if (!player) return null;
      const collision = getCollision ? getCollision() : null;
      player.teleport(x, y, z, yaw, pitch, collision);
      if (cameraRig) cameraRig.snap(player);
      post.render(1 / 60);
      return getPlayerSnapshot();
    },

    /**
     * Deterministically simulate `seconds` of movement using `cmd` (plain object
     * or `(elapsed, stepIndex) => cmd` function) at fixed `stepDt` (default 1/60 s).
     */
    simulate(cmd = {}, seconds = 0.5, stepDt = 1 / 60) {
      if (!simulate) {
        return { ok: false, reason: 'Simulation driver unavailable' };
      }
      return simulate(cmd, seconds, stepDt);
    },

    /**
     * Raycast against the active CollisionWorld AABBs for inspection and testing.
     */
    raycast(origin, dir, maxDist = 100) {
      const collision = getCollision ? getCollision() : null;
      if (!collision) return null;
      const o = new THREE.Vector3(origin.x, origin.y, origin.z);
      const d = new THREE.Vector3(dir.x, dir.y, dir.z).normalize();
      const hit = collision.raycast(o, d, maxDist);
      if (!hit) return null;
      return {
        hit: true,
        distance: Number(hit.distance.toFixed(4)),
        point: {
          x: Number(hit.point.x.toFixed(4)),
          y: Number(hit.point.y.toFixed(4)),
          z: Number(hit.point.z.toFixed(4)),
        },
        normal: {
          x: hit.normal.x,
          y: hit.normal.y,
          z: hit.normal.z,
        },
        boxId: hit.box.id,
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
