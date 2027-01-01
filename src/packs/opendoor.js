/**
 * Level 10, OPEN DOOR. The registry loads this file when the mission is opened; the world, the mission, the sound and the
 * particles come in with build(). World origin x = 7200.
 */
import { OPENDOOR_SCENES } from '../cinematics/opendoorScenes.js';
import { OPENDOOR_NOW_LIGHTS, OPENDOOR_THEN_LIGHTS } from '../render/opendoorLights.js';
import { OPENDOOR_ZONES, opendoorZoneFor } from '../world/opendoor/layout.js';

export default {
  id: 'opendoor',
  scenes: OPENDOOR_SCENES,
  zones: OPENDOOR_ZONES,
  zoneFor: (x) => opendoorZoneFor(x),
  lights: { now: OPENDOOR_NOW_LIGHTS, then: OPENDOOR_THEN_LIGHTS, air: 'lab' },
  character: 'holt',
  loadout: null,
  endings: { 'l10-outro': { step: 'dead_click', scene: null, at: null } },

  async build(ctx) {
    const { scene, vmScene, camera, kit, settings, deps, cine, enemies, audio, viewmodel, shiftModes, eraGhost, createPairs, cast, lateArsenal, getTimeline, progress, yieldFrame } = ctx;
    progress?.(0.46, 'Counting four hundred...');
    const [{ buildOpendoorLevel }, { createOpendoorMission }, { createOpendoorAudio }, { createOpendoorFx }, { createTransitFx }, tandem] = await Promise.all([
      import('../world/opendoor/opendoorLevel.js'),
      import('../mission/opendoor.js'),
      import('../fx/opendoorAudio.js'),
      import('../fx/opendoorFx.js'),
      import('../fx/transitFx.js'),
      import('../combat/weapons/tandem.js'),
      // The gun this level hands out, and everybody who is in it, before the shaders are warmed.
      viewmodel?.loadWeapon?.('palisade'),
      cast?.prepare?.(['sato', 'nell', 'ines'], { crowd: ['now', 'then'] }),
    ]);
    await shiftModes?.ready;
    await yieldFrame?.();
    progress?.(0.5, 'Breaking the tiers...');
    const level = buildOpendoorLevel({ scene, kit, camera, lighting: deps.lighting, quality: settings.quality, settings, createCrowd: (options) => cast.createCrowd(options) });
    await yieldFrame?.();
    progress?.(0.57, 'Opening the park...');

    const sound = createOpendoorAudio({ audio, settings });
    const glass = createOpendoorFx({ settings });
    // The launcher brings the pool of particles along; without it the level has its own.
    const own = lateArsenal?.transitFx ? null : createTransitFx({ scene, settings });
    const particles = own ?? lateArsenal.transitFx;
    particles.setVisible(false);
    particles.setTimeline(getTimeline());

    const mission = createOpendoorMission({ ...deps, cutscenes: cine, level, shiftModes, eraGhost, createPairs, cast, sound, particles, glass, viewmodel, vmScene, settings });
    // The Tandem-2, if he carries one, looks for its second man in the worlds of this level.
    const aim = { origin: deps.player.pos.clone(), dir: deps.player.pos.clone() };
    const unlink = Reflect.get(tandem, 'linkTandem')?.({
      collision: level.collision,
      aim() {
        deps.cameraRig.getAimRay(deps.player, aim.origin, aim.dir);
        return aim;
      },
    });
    // The collision lifts the camera out of his eyes while the game runs on. The rig is the one that sets it each frame.
    const rig = deps.cameraRig;
    const rigTick = rig.tick;
    const lifted = function lifted(dt, player) {
      rigTick.call(rig, dt, player);
      mission.applyCamera(dt, camera);
    };
    rig.tick = lifted;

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
        if (rig.tick === lifted) rig.tick = rigTick;
        mission.dispose();
        unlink?.();
        glass.dispose();
        sound.dispose();
        own?.dispose();
        level.dispose();
      },
    };
  },
};
