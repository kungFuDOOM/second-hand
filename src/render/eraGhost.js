import * as THREE from 'three';
import { eraLink } from '../world/shift.js';

/**
 * The other era as an edge-lit ghost over this one. The drawing is in eraGhostPass.js, which is asked for behind a mission's
 * loading card, never by the title.
 * `setAmount(k)` shows the ghost at 0 to 1 by a level's own hand (null gives it back), for scenes and set pieces.
 * A shift mode that opens both eras uses `setDual`.
 */
export function createEraGhost({ scene, link = eraLink } = {}) {
  const group = new THREE.Group(); // for things a level wants to stand in the ghost
  group.name = 'era-ghost';
  scene?.add(group);
  let own = null;
  let dual = 0;
  let target = 0;
  let warm = false;
  let shown = 0;

  function apply() {
    const next = warm ? 1 : Math.max(dual, own ?? 0);
    if (next > 0) link.post?.loadGhost?.();
    if (next > 0 || shown > 0) link.post?.setGhost?.(next, 1 - (link.shift?.timeline ?? 0), warm ? 1 : dual);
    shown = next;
  }

  const api = {
    group,
    get amount() {
      return shown;
    },
    setAmount(k) {
      own = k === null || k === undefined ? null : Math.min(1, Math.max(0, k));
      apply();
    },
    setDual(on) {
      target = on ? 1 : 0;
      if (!on) dual = 0; // the era he lands in is there at once, like any arrival
      apply();
    },
    tick(dt) {
      if (dual !== target) dual = Math.min(target, dual + dt / 0.14);
      apply();
    },
    setWarmupVisible(visible) {
      warm = Boolean(visible);
      if (warm) link.post?.warmGhost?.();
      apply();
    },
    setTimeline() {},
    dispose() {
      own = null;
      dual = target = 0;
      warm = false;
      apply();
      scene?.remove(group);
    },
  };
  link.ghost = api;
  return api;
}
