/**
 * Level 11, THREE DAYS: everything of it, loaded when the mission is picked and gone when another one is.
 * The world is world/threedays, the mission mission/threedays.js, the scenes cinematics/threedaysScenes.js.
 */
import { THREEDAYS_SCENES } from '../cinematics/threedaysScenes.js';
import { THREEDAYS_VOICE_IDS } from '../mission/threedaysLines.js';
import { THREEDAYS_LIGHTS } from '../render/threedaysLights.js';
import { ORIGIN_X, SPAWNS, THREEDAYS_ZONES, threedaysZoneFor } from '../world/threedays/layout.js';

export { ORIGIN_X };

/**
 * The last card counts time and clicks. The card is shared and always shows four numbers, so the two that mean nothing
 * here are put away while it is up, and come back before anybody else uses it.
 */
function createLastCard() {
  const stat = (key) => document.querySelector(`#end-card [data-k="${key}"]`)?.parentElement ?? null;
  const say = (el, text) => el && (el.textContent = text);
  const rename = (clicks) => {
    say(stat('shifts')?.querySelector('span'), clicks ? 'Clicks' : 'Shifts');
    say(document.querySelector('#end-card .ec-sub'), clicks ? '12 October 2411' : 'Shift complete');
    for (const key of ['kills', 'deaths']) if (stat(key)) stat(key).hidden = clicks;
    const grid = document.querySelector('#end-card .ec-stats');
    if (grid) grid.style.gridTemplateColumns = clicks ? 'repeat(2, minmax(96px, 1fr))' : '';
  };
  return { show: () => rename(true), restore: () => rename(false) };
}

export default {
  id: 'threedays',
  scenes: THREEDAYS_SCENES,
  zones: THREEDAYS_ZONES,
  zoneFor: (x, _y, z) => threedaysZoneFor(x, z),
  lights: { now: THREEDAYS_LIGHTS, then: THREEDAYS_LIGHTS, air: 'open' },
  character: 'holt',
  loadout: () => [],
  voices: THREEDAYS_VOICE_IDS,
  endings: { 'l11-outro': { step: 'ending', scene: null, at: [SPAWNS.ending.x, 0, SPAWNS.ending.z] } },
  async build(ctx) {
    const { scene, vmScene, kit, settings, deps, cine, shiftModes, cast, viewmodel, audio, progress, yieldFrame } = ctx;
    progress?.(0.34, 'Opening the park gate...');
    await yieldFrame?.();
    const [{ buildThreedaysLevel }, { createThreedaysMission }, { createThreedaysAudio }, { createThreedaysFx }, { setBeaconOpen }] = await Promise.all([
      import('../world/threedays/threedaysLevel.js'), import('../mission/threedays.js'), import('../fx/threedaysAudio.js'), import('../fx/threedaysFx.js'), import('../viewmodel/weapons/beacon.js'),
      cast?.prepare?.(['ines', 'nell', 'sato', 'brandt'], { crowd: 'then' }),
      viewmodel?.loadWeapon?.('beacon'), // given to him on the barrier: built and warmed now
    ]);
    progress?.(0.44, 'Laying out Merrow...');
    await yieldFrame?.();
    const level = buildThreedaysLevel({ scene, kit, cast, quality: settings?.quality ?? 'High' });
    const flareFx = createThreedaysFx({ scene, settings });
    flareFx.setQuality(settings?.quality ?? 'High');
    const sound = createThreedaysAudio({ audio });
    const setLowered = (k) => {
      if (vmScene) vmScene.position.y = -0.16 * k;
    };
    const mission = createThreedaysMission({ ...deps, level, cutscenes: cine, shiftModes, cast, viewmodel, sound, flareFx, setBeaconOpen, setLowered, settings, card: createLastCard() });
    return {
      level,
      mission,
      setVisible(on) {
        level.setVisible(on);
        if (!on) flareFx.clear();
      },
      setTimeline() {},
      setQuality(tier) {
        level.setQuality(tier);
        flareFx.setQuality(tier);
      },
      setWarmupVisible(on, camera) {
        level.setWarmupVisible(on);
        flareFx.setWarmupVisible(on, camera);
      },
      dispose() {
        mission.dispose();
        sound.dispose();
        flareFx.dispose();
        level.dispose();
        setLowered(0);
      },
    };
  },
};
