/**
 * Named actors and crowds. Small on purpose: the people themselves (kit.js and what it imports) load when a
 * mission asks for them, so the title and Levels 1 to 7 carry none of it.
 *
 * In a mission pack's build(): `await ctx.cast.prepare(['ines', 'nell'], { crowd: 'then' })`. Bodies are then built
 * and warmed behind the loading card. After that `enemies.acquireActor('ines')`, scene `actors` and
 * `cast.createCrowd()` work at once. Somebody who was not prepared stands in as a soldier until the body is ready.
 * Whoever the next mission does not prepare is thrown away when that mission is warm.
 */
import { Group } from 'three';
import { getSoldierAsset } from '../combat/soldierModel.js';

export const CAST_VARIANTS = Object.freeze(['ines', 'nell', 'sato', 'brandt', 'hart', 'rowan']);
const STAND_IN = 'watch';

export function createCast({ enemies } = {}) {
  let kit = null; // kit.js, once loaded
  let studio = null; // what it made: bodies by name, the crowd's bodies
  let wanted = new Set();
  let quality = null; // the last setQuality, whether or not anybody is here yet
  let tier = null; // the tier of the bodies in use
  const crowds = new Set();
  const dressed = new Map(); // actor -> name
  const own = { acquire: enemies?.acquireActor, release: enemies?.releaseActor, quality: enemies?.setQuality };

  async function open() {
    kit ??= await import('./kit.js');
    const asset = getSoldierAsset();
    if (!studio && asset) studio = kit.createStudio({ asset, scene: enemies.root.parent });
    return studio;
  }

  /** Builds people (and, with `crowd: 'then'`, 'now' or both in a list, the near bodies of a crowd) for the mission being loaded. */
  async function prepare(names = [], { crowd = null } = {}) {
    const ask = [...names.filter((name) => CAST_VARIANTS.includes(name)), ...(crowd ? [crowd].flat().map((era) => `crowd-${era}`) : [])];
    for (const name of ask) wanted.add(name);
    if (!(await open())) return;
    tier ??= quality ?? (getSoldierAsset().tiers.High ? 'High' : 'Low');
    await studio.build(ask, tier);
  }

  function dress(actor, name) {
    const body = studio?.body(name, tier);
    if (body) kit.dress(actor.root, body);
    return Boolean(body);
  }

  function acquireActor(variant = 'asf') {
    if (!CAST_VARIANTS.includes(variant)) return own.acquire?.(variant) ?? null;
    const ready = studio?.body(variant, tier);
    const actor = own.acquire?.(ready ? 'asf' : STAND_IN) ?? null;
    if (!actor) return null;
    dressed.set(actor, variant);
    if (!dress(actor, variant)) prepare([variant]).catch((error) => console.warn('[cast] body failed to load', error));
    return actor;
  }

  function releaseActor(actor) {
    own.release?.(actor);
    if (!dressed.delete(actor)) return;
    // Back into uniform: only a change of variant puts the soldier's own mesh on again.
    actor.setVariant('holt');
    actor.setVariant('asf');
    actor.root.scale.setScalar(1);
  }

  if (enemies?.acquireActor) {
    enemies.acquireActor = acquireActor;
    enemies.releaseActor = releaseActor;
    enemies.setQuality = (next) => {
      own.quality?.(next);
      const to = next === 'Low' ? 'Low' : 'High';
      if (to === quality) return;
      quality = to;
      if (tier === null || !studio) return;
      // The bodies in use stay on until the other tier's are made.
      studio.build(studio.names(), to).then(() => {
        if (quality !== to) return; // changed again meanwhile
        tier = to;
        studio.drop((name, t) => t === to);
      }, (error) => console.warn('[cast] bodies for this quality failed', error));
    };
  }

  return {
    prepare,
    acquireActor,
    releaseActor,
    createCrowd(options) {
      // Asked for before prepare(): an empty group that fills when the code is here.
      const crowd = kit ? kit.createCrowd(options, () => studio) : deferred(options, open, () => kit, () => studio);
      crowds.add(crowd);
      const { step, dispose, ...handle } = crowd;
      // cast.tick() moves every crowd made here, so a level that ticks its own does no harm.
      return { ...handle, tick() {}, dispose() { crowds.delete(crowd); dispose(); } };
    },
    tick(dt) {
      for (const [actor, name] of dressed) dress(actor, name); // a quality change puts them back into uniform
      for (const crowd of crowds) crowd.step(dt);
    },
    setWarmupVisible(on) {
      if (!studio) return;
      studio.setWarmupVisible(on, tier);
      if (on) return;
      studio.drop((name, t) => wanted.has(name) && t === tier);
      wanted = new Set();
    },
    dispose() {
      for (const crowd of crowds) crowd.dispose();
      crowds.clear();
      studio?.drop(() => false);
    },
  };
}

function deferred(options, open, getKit, getStudio) {
  let real = null;
  let gone = false;
  const said = {};
  const mesh = new Group();
  mesh.name = 'crowd';
  open().then(() => {
    if (gone) return;
    real = getKit().createCrowd(options, getStudio);
    mesh.add(real.mesh);
    for (const [name, value] of Object.entries(said)) real[name](value);
  });
  const pass = (name) => (value) => {
    said[name] = value;
    real?.[name](value);
  };
  return {
    mesh,
    setPlayer: pass('setPlayer'),
    setLow: pass('setLow'),
    setProgress: pass('setProgress'),
    setCrouch: pass('setCrouch'),
    step: (dt) => real?.step(dt),
    dispose() {
      gone = true;
      real?.dispose();
      mesh.removeFromParent();
    },
  };
}
