/**
 * Level 9, OVERLAP. The registry loads this file when the mission is opened; the world, the mission, the sound and the
 * particles come in with build(). World origin x = 6800.
 */
import { OVERLAP_SCENES } from '../cinematics/overlapScenes.js';
import { OVERLAP_NOW_LIGHTS, OVERLAP_THEN_LIGHTS } from '../render/overlapLights.js';
import { OVERLAP_ZONES, overlapZoneFor } from '../world/overlap/layout.js';

export default {
  id: 'overlap',
  scenes: OVERLAP_SCENES,
  zones: OVERLAP_ZONES,
  zoneFor: (x) => overlapZoneFor(x),
  lights: { now: OVERLAP_NOW_LIGHTS, then: OVERLAP_THEN_LIGHTS, air: 'lab' },
  character: 'holt',
  loadout: null,
  // The mission runs the scene itself, so that its hooks (cameras, command post, recordings) are there.
  endings: { 'l9-outro': { step: 'outro', scene: null, at: null } },

  async build(ctx) {
    const { scene, camera, kit, settings, deps, cine, enemies, audio, viewmodel, shiftModes, eraGhost, createPairs, cast, lateArsenal, getTimeline, progress, yieldFrame } = ctx;
    progress?.(0.46, 'Reading the survey...');
    const [{ buildOverlapLevel }, { createOverlapMission }, { createOverlapAudio }, { createOverlapFx }, { createTransitFx }, { registerBreacherRoles }, { linkTandem }, { BREACHER_ROLE, LINE_ROLE }] = await Promise.all([
      import('../world/overlap/overlapLevel.js'),
      import('../mission/overlap.js'),
      import('../fx/overlapAudio.js'),
      import('../fx/overlapFx.js'),
      import('../fx/transitFx.js'),
      import('../combat/breacher.js'),
      import('../combat/weapons/tandem.js'),
      import('../world/overlap/encounters.js'),
      // Both guns this level hands out, before the shaders are warmed.
      viewmodel?.loadWeapon?.('provost'),
      viewmodel?.loadWeapon?.('tandem'),
    ]);
    await yieldFrame?.();
    progress?.(0.5, 'Pouring the underways...');
    const level = buildOverlapLevel({ scene, kit, camera, lighting: deps.lighting, quality: settings.quality, settings, createCrowd: (options) => cast.createCrowd(options) });
    await yieldFrame?.();
    progress?.(0.57, 'Packing forty bags...');

    const sound = createOverlapAudio({ audio, settings });
    const glass = createOverlapFx({ camera, settings });
    // The launcher brings the pool of particles along; without it the level has its own.
    const own = lateArsenal?.transitFx ? null : createTransitFx({ scene, settings });
    const particles = own ?? lateArsenal.transitFx;
    particles.setVisible(false);
    particles.setTimeline(getTimeline());

    let mission = null;
    // Before the mission, which puts the soldiers up.
    const dropRoles = registerBreacherRoles(enemies, { breacher: BREACHER_ROLE, line: LINE_ROLE, families: () => mission?.families() ?? [], onHold: () => mission?.onHold() });
    mission = createOverlapMission({ ...deps, cutscenes: cine, level, shiftModes, eraGhost, createPairs, sound, particles, glass, viewmodel, settings });
    const aim = { origin: deps.player.pos.clone(), dir: deps.player.pos.clone() };
    const unlink = linkTandem({
      collision: level.collision,
      aim() {
        deps.cameraRig.getAimRay(deps.player, aim.origin, aim.dir);
        return aim;
      },
      onFire: ({ era }) => sound.secondReport(era),
    });

    const tickLevel = level.tick;
    level.tick = (dt) => {
      tickLevel(dt);
      own?.tick(dt, camera);
    };
    return {
      level,
      mission,
      setVisible(on) {
        level.setVisible(on);
        particles.setVisible(on);
      },
      setTimeline: (era) => particles.setTimeline(era),
      setQuality(tier) {
        level.setQuality(tier);
        own?.setQuality(tier);
      },
      setWarmupVisible(on, cam) {
        level.setWarmupVisible(on);
        own?.setWarmupVisible(on, cam);
      },
      dispose() {
        mission.dispose();
        unlink();
        dropRoles?.();
        glass.dispose();
        sound.dispose();
        own?.dispose();
        level.dispose();
      },
    };
  },
};
