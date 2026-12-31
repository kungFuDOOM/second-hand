/**
 * Breach-40, Cinder-8 and slots 9 to 12 for any loadout. Combines with a level's own extra targets.
 */
export async function createLateArsenal({
  scene,
  audio,
  fx,
  settings,
  viewmodel,
  getTimeline,
  loadout = [],
  extra = null,
} = {}) {
  const carried = new Set(loadout);
  let transitFx = null;
  let launcher = null;
  let lance = null;
  const lateGuns = [];

  if (carried.has('launcher') || carried.has('lance')) {
    const [{ createTransitFx }, launcherKit, lanceKit] = await Promise.all([
      import('../fx/transitFx.js'),
      carried.has('launcher') ? import('../viewmodel/launcherKit.js') : Promise.resolve(null),
      carried.has('lance') ? import('../viewmodel/lanceKit.js') : Promise.resolve(null),
    ]);
    transitFx = createTransitFx({ scene, settings });
    transitFx.setVisible(false);
    if (carried.has('launcher')) {
      await viewmodel?.loadLauncher?.();
      launcher = launcherKit.createLauncherKit({ scene, audio, transitFx, fx, settings, getTimeline });
    }
    if (carried.has('lance')) {
      await viewmodel?.loadLance?.();
      lance = lanceKit.createLanceKit({ scene, audio, fx, settings, getTimeline });
    }
  }

  for (const id of ['provost', 'tandem', 'palisade', 'beacon']) {
    if (carried.has(id)) {
      await viewmodel?.loadWeapon?.(id);
      lateGuns.push(id);
    }
  }

  const provider = {
    launcher,
    lance,
    raycast(origin, dir, range, timeline) {
      return extra?.raycast?.(origin, dir, range, timeline) ?? launcher?.raycast?.(origin, dir, range, timeline) ?? lance?.raycast?.(origin, dir, range, timeline) ?? null;
    },
    applySplash(shell, collision) {
      extra?.applySplash?.(shell, collision);
      launcher?.applySplash?.(shell, collision);
    },
  };

  return {
    provider,
    transitFx,
    launcher,
    lance,
    lateGuns,
    setWarmupVisible(visible, camera) {
      transitFx?.setWarmupVisible?.(visible, camera);
      launcher?.setWarmupVisible?.(visible, camera);
      lance?.setWarmupVisible?.(visible, camera);
    },
    setQuality(tier) {
      transitFx?.setQuality?.(tier);
    },
    tick(dt, camera) {
      transitFx?.tick?.(dt, camera);
      launcher?.tick?.(dt, camera);
      lance?.tick?.(dt, camera);
    },
    dispose() {
      launcher?.dispose?.();
      lance?.dispose?.();
      transitFx?.dispose?.();
      viewmodel?.unloadLauncher?.();
      viewmodel?.unloadLance?.();
      for (const id of lateGuns) viewmodel?.unloadWeapon?.(id);
    },
  };
}
