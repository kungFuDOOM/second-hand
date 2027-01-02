import * as THREE from 'three';
import { isScrubberX, scrubberZoneFor } from '../world/scrubber/layout.js';
import { isSpineX, spineZoneFor } from '../world/spine/layout.js';
import { isOldHarbourX, oldHarbourZoneFor } from '../world/harbour/layout.js';
import { isRecoveryX, recoveryZoneFor } from '../world/recovery/layout.js';
import { bulwarkZoneFor, isBulwarkX } from '../world/bulwark/layout.js';
import { isTransitX, transitZoneFor } from '../world/transit/layout.js';
import { harbourZoneFor } from '../world/sealing/harbourWorks.js';
import { PLAYER_TUNING } from '../player/player.js';

/**
 * Installs the `window.__sh` inspection and deterministic automation hook.
 * Later units (U4-U8) register real shift, combat, and Escapement handlers
 * onto this surface without breaking earlier callers.
 */
export function createDebugHook({
  renderer,
  post,
  loop,
  settings,
  time = null,
  input,
  events = null,
  state,
  player,
  cameraRig,
  shift,
  audio,
  weapon,
  hud = null,
  getCollision,
  getLevel,
  getLighting,
  getAtmosphere = null,
  getViewmodel,
  getTargets,
  getEnemies,
  getPickups = null,
  getFx,
  getMission = null,
  getCinematics = null,
  getMissionId = null,
  onLoadMission = null,
  onJump = null,
  simulate,
  getTransit = null,
  getBulwark = null,
  getPack = null,
  onTeleport = null,
  onFire,
  onReload,
  onShift,
  onTimelineChange,
  onQualityChange,
}) {
  function getPlayerSnapshot() {
    if (!player) return null;
    const pState = player.getState();
    const cState = cameraRig ? cameraRig.getState() : null;
    return cState ? { ...pState, ...cState } : pState;
  }

  function getLevelSnapshot() {
    const lvl = getLevel ? getLevel() : null;
    if (!lvl) return null;
    return {
      bounds: lvl.bounds,
      spawn: lvl.spawn,
      denialSpots: lvl.denialSpots,
      vantages: lvl.vantages,
      stats: lvl.stats,
      cityHidden: Boolean(lvl.cityHidden),
      harbourVisible: Boolean(lvl.extensions?.['sealing-s4']?.group?.visible),
    };
  }

  const vmApi = {
    play(name, options = {}) {
      const vm = getViewmodel ? getViewmodel() : null;
      if (!vm) return null;
      const result = vm.play(name, options);
      if (options.renderNow !== false && state.ready) {
        post.render(0);
      }
      return result;
    },
    setPose(pose, { renderNow = true } = {}) {
      const vm = getViewmodel ? getViewmodel() : null;
      if (!vm) return null;
      const result = vm.setPose(pose);
      if (renderNow && state.ready) {
        post.render(0);
      }
      return result;
    },
    seek(name, seconds = 0, { renderNow = true } = {}) {
      const vm = getViewmodel ? getViewmodel() : null;
      if (!vm) return null;
      const result = vm.seek(name, seconds);
      if (renderNow && state.ready) {
        post.render(0);
      }
      return result;
    },
    resume() {
      const vm = getViewmodel ? getViewmodel() : null;
      return vm ? vm.resume() : null;
    },
    startReload(kind = 'tac') {
      const vm = getViewmodel ? getViewmodel() : null;
      if (!vm) return null;
      const result = vm.startReload(kind);
      if (state.ready) post.render(0);
      return result;
    },
    cancelReloadForSprint() {
      const vm = getViewmodel ? getViewmodel() : null;
      return vm ? vm.cancelReloadForSprint() : null;
    },
    startInspect({ renderNow = true } = {}) {
      const vm = getViewmodel ? getViewmodel() : null;
      if (!vm) return null;
      const result = vm.startInspect();
      if (renderNow && state.ready) post.render(0);
      return result;
    },
    cancelInspect(reason = 'debug') {
      const vm = getViewmodel ? getViewmodel() : null;
      return vm ? vm.cancelInspect(reason) : null;
    },
    triggerRecoil(options = {}) {
      const vm = getViewmodel ? getViewmodel() : null;
      if (!vm) return null;
      vm.triggerRecoil(options);
      return vm.getState();
    },
    getClips() {
      const vm = getViewmodel ? getViewmodel() : null;
      return vm ? vm.getClips() : null;
    },
    getState() {
      const vm = getViewmodel ? getViewmodel() : null;
      return vm ? vm.getState() : null;
    },
    onBeat(callback) {
      const vm = getViewmodel ? getViewmodel() : null;
      return vm ? vm.onBeat(callback) : () => {};
    },
    onReload(callback) {
      const vm = getViewmodel ? getViewmodel() : null;
      return vm ? vm.onReload(callback) : () => {};
    },
  };

  const api = {
    version: '0.8.0-u8',

    vm: vmApi,

    get ready() {
      return state.ready;
    },

    get timeline() {
      return state.timeline;
    },

    get timeScale() {
      return time ? time.scale : 1.0;
    },

    get lastShiftFrame() {
      return shift ? shift.lastShiftFrame : -1;
    },

    get programCount() {
      return renderer.info.programs ? renderer.info.programs.length : 0;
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

    get input() {
      return input ? input.getState() : null;
    },

    get player() {
      return getPlayerSnapshot();
    },

    get level() {
      return getLevelSnapshot();
    },

    get weapon() {
      return weapon ? weapon.getState() : null;
    },
    unlockWeapon(id) {
      return weapon ? weapon.unlock(id, { equip: false }) : false;
    },
    setLoadout(ids) {
      return weapon ? weapon.setUnlocked(ids) : [];
    },

    get targets() {
      return getTargets && getTargets() ? getTargets().getState() : null;
    },

    get enemies() {
      return getEnemies && getEnemies() ? getEnemies().getList() : [];
    },

    get pickups() {
      return getPickups && getPickups() ? getPickups().getList() : [];
    },

    get ammoDrops() {
      return getPickups && getPickups() ? getPickups().getAmmoDrops?.() ?? [] : [];
    },

    get hud() {
      return hud ? hud.getState() : null;
    },

    /**
     * Mission loader: jump('sendoff' | 'outro' | 'l1-end' | 'l2-outro' | 'l3-outro' | 'l5-outro' | 'l6-outro' | 'l7-outro' | 'scrubber' | 'scrubber:core_fight' | 'spine:shaft_climb' | 'harbour:sluice_gate' | 'recovery:core_hold' | 'transit:drive_a1' | 'bulwark:legs').
     * mission.load(id, { fresh }) swaps missions the way the title and the end card do.
     */
    jump: (target) => (onJump ? onJump(target) : { ok: false, reason: 'Jump unavailable' }),

    mission: {
      get id() {
        return getMissionId ? getMissionId() : null;
      },
      load: (id, options = {}) => (onLoadMission ? onLoadMission(id, options) : null),
      get state() {
        const m = getMission ? getMission() : null;
        return m ? m.getState() : null;
      },
      getState() {
        const m = getMission ? getMission() : null;
        return m ? m.getState() : null;
      },
      start(options = {}) {
        const m = getMission ? getMission() : null;
        return m ? m.start(options) : null;
      },
      stop(options = {}) {
        const m = getMission ? getMission() : null;
        return m ? m.stop(options) : null;
      },
      skipTo(step, options = {}) {
        const m = getMission ? getMission() : null;
        return m ? m.skipTo(step, options) : { ok: false, reason: 'Mission unavailable' };
      },
      completeStep(options = {}) {
        const m = getMission ? getMission() : null;
        return m ? m.completeStep(options) : { ok: false, reason: 'Mission unavailable' };
      },
      checkpoint(customSpawn = null) {
        const m = getMission ? getMission() : null;
        return m ? m.checkpoint(customSpawn) : null;
      },
      clearCheckpoint() {
        const m = getMission ? getMission() : null;
        return m ? m.clearCheckpoint() : false;
      },
      resetSection() {
        const m = getMission ? getMission() : null;
        return m ? m.resetSection() : false;
      },
    },

    /**
     * Cutscene director surface: state getters, play/skip/reset, and a deterministic `advance(seconds)`
     * that runs the exact frame order (the director only advances while the game is live).
     */
    cinematics: {
      get state() {
        const c = getCinematics ? getCinematics() : null;
        return c ? c.getState() : null;
      },
      getState() {
        const c = getCinematics ? getCinematics() : null;
        return c ? c.getState() : null;
      },
      get current() {
        const c = getCinematics ? getCinematics() : null;
        return c ? c.getState().current : null;
      },
      get shotIndex() {
        const c = getCinematics ? getCinematics() : null;
        return c ? c.getState().shotIndex : -1;
      },
      get elapsed() {
        const c = getCinematics ? getCinematics() : null;
        return c ? c.getState().elapsed : 0;
      },
      get played() {
        const c = getCinematics ? getCinematics() : null;
        return c ? c.getState().played : [];
      },
      list() {
        const c = getCinematics ? getCinematics() : null;
        return c ? c.list() : [];
      },
      play(id, options = {}) {
        const c = getCinematics ? getCinematics() : null;
        return c ? c.play(id, options) : false;
      },
      skip() {
        const c = getCinematics ? getCinematics() : null;
        return c ? c.skip() : false;
      },
      reset() {
        const c = getCinematics ? getCinematics() : null;
        if (c) c.reset();
        return true;
      },
      setEnabled(value) {
        const c = getCinematics ? getCinematics() : null;
        return c ? c.setEnabled(value) : false;
      },
      setDebugCamera(pos, look, fov) {
        const c = getCinematics ? getCinematics() : null;
        if (c) c.setDebugCamera(pos, look, fov);
        return Boolean(c);
      },
      /** Stands a posed cutscene actor in the world (close ups of the soldier variants). */
      stageActor(variant, [x, y, z], yaw = 0, clip = 'Idle_Gun', time = 0.5) {
        const actor = getEnemies?.()?.acquireActor(variant);
        if (!actor) return false;
        actor.setPose(x, y, z, yaw);
        actor.play(clip, { fade: 0 });
        actor.update(time);
        return true;
      },
      advance(seconds = 1, options = {}) {
        if (!simulate) return null;
        simulate({}, seconds, 1 / 30, options);
        const c = getCinematics ? getCinematics() : null;
        return c ? c.getState() : null;
      },
    },

    get events() {
      return events
        ? {
            on: events.on,
            once: events.once,
            off: events.off,
          }
        : null;
    },

    on(eventName, callback) {
      return events ? events.on(eventName, callback) : () => {};
    },

    getState() {
      const lightRig = getLighting ? getLighting() : null;
      return {
        ready: state.ready,
        timeline: state.timeline,
        timelineLabel: state.timeline === 0 ? 'THEN' : 'NOW',
        timeScale: time ? Number(time.scale.toFixed(4)) : 1.0,
        time: time ? time.getState() : null,
        quality: settings.quality,
        testMode: state.testMode,
        playing: Boolean(state.playing),
        pointerLocked: state.pointerLocked,
        warmup: state.warmup,
        settings: settings.snapshot(),
        input: input ? input.getState() : null,
        player: getPlayerSnapshot(),
        level: getLevelSnapshot(),
        shift: shift ? shift.getState() : null,
        shiftFx: post.getShiftFxState ? post.getShiftFxState() : null,
        viewmodel: getViewmodel && getViewmodel() ? getViewmodel().getState() : null,
        escapement:
          getViewmodel && getViewmodel() && getViewmodel().escapement
            ? getViewmodel().escapement.getState()
            : null,
        audio: audio ? audio.getState() : null,
        weapon: weapon ? weapon.getState() : null,
        targets: getTargets && getTargets() ? getTargets().getState() : null,
        enemies: getEnemies && getEnemies() ? getEnemies().getList() : [],
        pickups: api.pickups,
        mission: getMission && getMission() ? getMission().getState() : null,
        hud: hud ? hud.getState() : null,
        fx: getFx && getFx() ? getFx().getState() : null,
        lights: lightRig
          ? {
              directional: 1,
              hemisphere: 1,
              point: lightRig.pointLights.length,
              total: 2 + lightRig.pointLights.length,
            }
          : null,
        atmosphere: getAtmosphere && getAtmosphere() ? getAtmosphere().getStats() : null,
        autoQuality: settings.getAutoQualityState ? settings.getAutoQualityState() : null,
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
        shadowMapSize: settings.getShadowMapSize(),
        quality: settings.quality,
        qualityMode: settings.qualityMode,
        gtaoEnabled: post.passes.gtaoPass.enabled,
        bloomEnabled: post.passes.bloomPass.enabled,
        smaaEnabled: post.passes.smaaPass.enabled,
        passTimings: post.getPassTimings ? post.getPassTimings() : null,
      };
    },

    setProfiling(enabled) {
      const active = Boolean(enabled);
      loop.setProfiling?.(active);
      post.setProfiling?.(active);
      return active;
    },

    /** Compiled shader programs (type and cache key), to find one the boot warmup missed. */
    getPrograms: () => (renderer.info.programs ?? []).map((p) => ({ type: p.type, name: p.name, key: p.cacheKey })),

    getProfile() {
      const measures =
        typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function'
          ? performance.getEntriesByType('measure')
          : [];
      const markSummary = {};
      for (const m of measures) {
        if (!m.name.startsWith('sh:')) continue;
        let bucket = markSummary[m.name];
        if (!bucket) {
          bucket = { count: 0, totalMs: 0, maxMs: 0 };
          markSummary[m.name] = bucket;
        }
        bucket.count += 1;
        bucket.totalMs += m.duration;
        if (m.duration > bucket.maxMs) bucket.maxMs = m.duration;
      }
      const marks = {};
      for (const [k, v] of Object.entries(markSummary)) {
        marks[k] = {
          count: v.count,
          avgMs: Number((v.totalMs / Math.max(1, v.count)).toFixed(3)),
          maxMs: Number(v.maxMs.toFixed(3)),
        };
      }
      return {
        timeline: state.timeline,
        timelineLabel: state.timeline === 0 ? 'THEN' : 'NOW',
        quality: settings.quality,
        qualityMode: settings.qualityMode,
        autoQuality: settings.getAutoQualityState ? settings.getAutoQualityState() : null,
        render: api.getRenderInfo(),
        stages: loop.getStageTimings ? loop.getStageTimings() : null,
        passes: post.getPassTimings ? post.getPassTimings() : null,
        marks,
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
      const lightRig = getLighting ? getLighting() : null;
      if (lightRig?.setZone) {
        const pack = getPack ? getPack() : null;
        const zone = pack?.zoneFor
          ? pack.zoneFor(player.pos.x, player.pos.y, player.pos.z)
          : isBulwarkX(player.pos.x) && player.pos.x < 6400
            ? bulwarkZoneFor(player.pos.x, player.pos.y)
            : isTransitX(player.pos.x)
            ? transitZoneFor(player.pos.x)
            : isRecoveryX(player.pos.x)
            ? recoveryZoneFor(player.pos.x)
            : isOldHarbourX(player.pos.x)
            ? oldHarbourZoneFor(player.pos.x)
            : isSpineX(player.pos.x)
            ? spineZoneFor(player.pos.x)
            : isScrubberX(player.pos.x)
            ? scrubberZoneFor(player.pos.x)
            : player.pos.x < -65.4
            ? 'pod-bay'
            : player.pos.x < -19.5
              ? 'ration-corridor'
              : player.pos.x < -16.2
                ? 'then-arcade'
                : harbourZoneFor(player.pos.x) || 'merrow';
        lightRig.setZone(zone);
      }
      if (cameraRig) cameraRig.snap(player);
      if (onTeleport) onTeleport();
      post.render(1 / 60);
      return getPlayerSnapshot();
    },

    /**
     * Deterministically simulate `seconds` of movement using `cmd` (plain object
     * or `(elapsed, stepIndex) => cmd` function) at fixed `stepDt` (default 1/60 s).
     */
    simulate(cmd = {}, seconds = 0.5, stepDt = 1 / 60, options = {}) {
      if (!simulate) {
        return { ok: false, reason: 'Simulation driver unavailable' };
      }
      return simulate(cmd, seconds, stepDt, options);
    },

    /** Turns the player's eyes without moving him or drawing a frame. */
    look(yaw, pitch = 0) {
      player?.setLook?.(yaw, pitch);
    },

    /** Level 7: breaks joint `i` of the Bulwark, or its core with 'core'. The state is in `mission.state.bulwark`. */
    breakBulwark(part) {
      const fight = getBulwark?.()?.fight;
      return fight ? Boolean(part === 'core' ? fight.breakCore() : fight.breakJoint(part)) : false;
    },
    /** Level 7: where joint `i` is now, for a script that aims at it. */
    bulwarkJoint(i) {
      const fight = getBulwark?.()?.fight;
      if (!fight) return null;
      const { x, y, z } = fight.jointAt(i, player.pos.clone());
      return { x, y, z };
    },

    /**
     * Level 6: drives the Jackal by itself for `seconds`, reading the road like a player would (vehicle/autodriver.js).
     * Stops early once `until(missionState)` holds. `boost`: use it on the straights.
     */
    autodrive({ seconds = 5, stepDt = 1 / 60, boost = false, until = null, renderNow = true } = {}) {
      const mission = getMission ? getMission() : null;
      const systems = getTransit ? getTransit() : null;
      if (!systems?.autodrive || !mission?.driving) return { ok: false, reason: 'Not at the wheel' };
      const memory = {};
      let left = seconds;
      let done = false;
      while (left > 0 && mission.driving && !done) {
        const step = Math.min(0.25, left);
        simulate(() => systems.autodrive(mission.driveView, memory, { boost }), step, stepDt, { renderNow: false });
        left -= step;
        done = Boolean(until?.(mission.getState()));
      }
      if (renderNow) post.render(1 / 60);
      return { ok: true, done, seconds: seconds - left, state: mission.getState() };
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

    /**
     * Tests 0.6 m shift clearance at (x, y, z) against either THEN (0) or NOW (1)
     * CollisionWorld so level denial zones can be verified deterministically.
     */
    testClearance(timeline, x, y, z, maxPush = 0.6) {
      const lvl = getLevel ? getLevel() : null;
      if (!lvl) return null;
      const target = timeline === 1 || timeline === 'NOW' ? lvl.collision.now : lvl.collision.then;
      const res = target.findClearance(
        x,
        y,
        z,
        PLAYER_TUNING.radius,
        PLAYER_TUNING.standHeight,
        maxPush
      );
      return {
        ok: res.ok,
        x: Number(res.x.toFixed(4)),
        y: Number(res.y.toFixed(4)),
        z: Number(res.z.toFixed(4)),
        blockingBoxId: res.blockingBox ? res.blockingBox.id : null,
      };
    },

    setTimeline(timeline) {
      const next = timeline === 1 || timeline === 'NOW' ? 1 : 0;
      if (onTimelineChange) {
        return onTimelineChange(next);
      }
      state.timeline = next;
      post.setTimeline(next);
      post.resetTemporalHistory();
      return next;
    },

    setPaused(paused) {
      if (paused) {
        loop.stop();
      } else {
        loop.start();
      }
      return !loop.running;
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

    /**
     * Triggers a timeline shift through the full U4 shift state machine
     * (clearance check, denial wireframe/buzz on block, or instant swap + shiftEffects).
     */
    shift(options = {}) {
      if (onShift) {
        return onShift(options);
      }
      return { ok: false, reason: 'Shift handler unavailable' };
    },

    onShift(callback) {
      return shift ? shift.on('shift', callback) : () => {};
    },

    onDeny(callback) {
      return shift ? shift.on('deny', callback) : () => {};
    },

    /** Test hook: sets the music state directly (the director may change it again on its next tick). */
    setMusicState(state) {
      audio?.setMusicState?.(state);
      return audio ? audio.getState().mix.musicState : null;
    },

    fire(n = 1, options = {}) {
      if (onFire) {
        return onFire(n, options);
      }
      return { ok: false, reason: 'Weapon handler unavailable' };
    },

    reload(options = {}) {
      if (onReload) {
        return onReload(options);
      }
      return { ok: false, reason: 'Weapon reload handler unavailable' };
    },

    inspect(options = {}) {
      const vm = getViewmodel ? getViewmodel() : null;
      if (!vm) return { started: false, reason: 'Viewmodel unavailable' };
      const result = vm.startInspect();
      if (options.renderNow !== false && state.ready) {
        post.render(0);
      }
      return { ...result, viewmodel: vm.getState() };
    },

    /** Restores the player to full health (lets scripted bots survive long fights). */
    healPlayer() {
      if (player) player.resetHealth();
      hud?.sync();
      return getPlayerSnapshot();
    },

    /** Sets player armor to an exact value (default: the starting 50). */
    setArmor(value) {
      if (player) player.resetArmor(value);
      hud?.sync();
      return getPlayerSnapshot();
    },

    damagePlayer(amount = 25, options = {}) {
      if (!player) return { applied: false, reason: 'Player unavailable' };
      const result = player.applyDamage(amount, {
        sourcePos: options.sourcePos ?? null,
        sourceId: options.sourceId ?? 'debug',
        timeline: state.timeline,
      });
      if (result.applied) {
        audio?.playPlayerHurt?.(result.damage);
      }
      hud?.sync();
      if (options.renderNow !== false && state.ready) {
        post.render(1 / 60);
      }
      return { ...result, player: getPlayerSnapshot() };
    },

    setMeter(meter) {
      hud?.setMeter?.(meter ?? null);
      hud?.sync?.();
      return hud ? hud.getState() : null;
    },

    /** Drives the HUD extras (banner, radio, hint, progress bar, radar ping) for layout checks and shots. */
    hudShow({ banner = null, radio = null, hint = null, progress = null, waypoint = null, unlock = null } = {}) {
      if (!hud) return null;
      if (unlock) hud.showUnlock(unlock);
      else if (unlock === false) hud.clearUnlock();
      if (banner) hud.banner(banner[0], banner[1] || '', banner[2]);
      if (Array.isArray(radio)) for (const [who, text] of radio) hud.radio(who, text, 60);
      if (hint) hud.hint(hint, 60);
      if (progress) hud.setProgress(progress[0], progress[1]);
      if (waypoint) hud.setWaypoint(waypoint[0], waypoint[1]);
      hud.sync();
      return hud.getState();
    },

    killAllEnemies(options = {}) {
      const manager = getEnemies ? getEnemies() : null;
      if (!manager) return { killedCount: 0, enemies: [] };
      const res = manager.killAll();
      hud?.sync();
      if (options.renderNow !== false && state.ready) {
        post.render(1 / 60);
      }
      return res;
    },

    resetCombat() {
      if (time) time.reset();
      if (audio) audio.setTimeScale?.(1.0);
      if (player) {
        player.resetHealth();
        player.resetArmor();
      }
      if (post) post.setDeathFade(0);
      if (weapon) weapon.reset();
      if (getTargets && getTargets()) getTargets().resetAll();
      if (getEnemies && getEnemies()) getEnemies().resetAll();
      if (getPickups && getPickups()) getPickups().resetAll();
      hud?.reset();
      return {
        player: getPlayerSnapshot(),
        weapon: weapon ? weapon.getState() : null,
        targets: getTargets && getTargets() ? getTargets().getState() : null,
        enemies: getEnemies && getEnemies() ? getEnemies().getList() : [],
        mission: getMission && getMission() ? getMission().getState() : null,
        hud: hud ? hud.getState() : null,
      };
    },

    inspectEscapement(enabled = true, options = {}) {
      const vm = getViewmodel ? getViewmodel() : null;
      if (!vm) return { ok: false, reason: 'Viewmodel unavailable' };
      const result = vm.inspectEscapement(enabled, options);
      if (options.renderNow !== false && state.ready) {
        post.render(0);
      }
      return { ok: true, ...result };
    },
  };

  window.__sh = api;
  window.__debug = api;
  window.__hinge = api;
  return api;
}
