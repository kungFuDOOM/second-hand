/**
 * Level 8, GARRICK: everything of it, loaded when the mission is picked and gone when another one is.
 * The world is world/garrick, the mission mission/garrick.js, the scenes cinematics/garrickScenes.js.
 */
import { GARRICK_SCENES } from '../cinematics/garrickScenes.js';
import { GARRICK_NOW_LIGHTS, GARRICK_THEN_LIGHTS } from '../render/garrickLights.js';
import { CONSOLE, GARRICK_ZONES, ORIGIN_X, garrickZoneFor } from '../world/garrick/layout.js';
import { GARRICK_VOICE_IDS } from '../mission/garrickLines.js';

export { ORIGIN_X };

export default {
  id: 'garrick',
  scenes: GARRICK_SCENES,
  zones: GARRICK_ZONES,
  zoneFor: (x) => garrickZoneFor(x),
  lights: { now: GARRICK_NOW_LIGHTS, then: GARRICK_THEN_LIGHTS, air: 'lab' },
  character: 'garrick',
  loadout: () => ['provost'],
  voices: GARRICK_VOICE_IDS,
  endings: { 'l8-outro': { step: 'log', scene: 'l8_outro', at: [CONSOLE.x, 0, 0] } },
  async build(ctx) {
    const { scene, kit, settings, deps, cine, shiftModes, cast, viewmodel, audio, progress, yieldFrame } = ctx;
    progress?.(0.34, 'Opening the command post...');
    await yieldFrame?.();
    const [{ buildGarrickLevel }, { createGarrickMission }, { createGarrickAudio }, { setProvostEmpty }] = await Promise.all([
      import('../world/garrick/garrickLevel.js'), import('../mission/garrick.js'), import('../fx/garrickAudio.js'), import('../viewmodel/weapons/provost.js'),
    ]);
    progress?.(0.44, 'Pouring the Dig...');
    await yieldFrame?.();
    const level = buildGarrickLevel({ scene, kit, quality: settings?.quality ?? 'High', settings });
    const sound = createGarrickAudio({ audio });
    // The needle on the rig is drawn here: nothing else ticks it.
    const mission = createGarrickMission({ ...deps, level, cutscenes: cine, shiftModes, cast, viewmodel, sound, setProvostEmpty, tetherRig: () => viewmodel?.tetherRig ?? null });
    viewmodel?.setWristDevice?.('tether'); // on the wrist before the shaders are warmed up
    return {
      level,
      mission,
      setVisible: (on) => level.setVisible(on),
      setTimeline() {},
      setQuality: (tier) => level.setQuality(tier),
      setWarmupVisible(on) {
        level.setWarmupVisible(on);
        if (on) viewmodel?.setWristDevice?.('tether');
      },
      dispose() {
        mission.dispose();
        sound.dispose();
        level.dispose();
      },
    };
  },
};
