/**
 * The people of level 10 who are not fought: Sato, Nell and Okafor at the mouth, Ines at her gates, Marsh at the path, the
 * two who pull the Colonel back. Actors from the shared pool, never in the enemy list, so a shot at one of them does nothing.
 */
export function createPeople({ cast = null, enemies = null }) {
  const list = new Map();
  const acquire = (variant) => cast?.acquireActor?.(variant) ?? enemies?.acquireActor?.(variant) ?? null;
  const release = (actor) => (cast?.releaseActor ? cast.releaseActor(actor) : enemies?.releaseActor?.(actor));
  const api = {
    /** yaw as actors have it: they face (sin yaw, cos yaw). `era`: only seen there, null for both. */
    put(id, variant, { x, y = 0, z, yaw = 0, clip = 'Idle_Gun', era = null }) {
      let p = list.get(id);
      if (!p) {
        const actor = acquire(variant);
        if (!actor) return null;
        p = { actor };
        list.set(id, p);
      }
      Object.assign(p, { x, y, z, yaw, era, route: null, speed: 1.5, clip });
      p.actor.setPose?.(x, y, z, yaw);
      p.actor.play?.(clip, { fade: 0 });
      return p;
    },
    /** Walks to the points and stands there, or is gone at the last of them. */
    walk(id, points, { speed = 1.5, leave = false } = {}) {
      const p = list.get(id);
      if (!p) return false;
      Object.assign(p, { route: points.map((q) => [...q]), speed, leave });
      p.actor.play?.('Walk', { fade: 0.25 });
      return true;
    },
    face(id, x, z) {
      const p = list.get(id);
      if (p) p.turnTo = Math.atan2(x - p.x, z - p.z);
    },
    play(id, clip) {
      list.get(id)?.actor.play?.(clip, { fade: 0.3 });
    },
    drop(id) {
      const p = list.get(id);
      if (!p) return;
      release(p.actor);
      list.delete(id);
    },
    clear() {
      for (const id of [...list.keys()]) api.drop(id);
    },
    has: (id) => list.has(id),
    at: (id) => list.get(id) ?? null,
    get size() {
      return list.size;
    },
    tick(dt, eras) {
      for (const [id, p] of list) {
        const to = p.route?.[0];
        if (to) {
          const d = Math.hypot(to[0] - p.x, to[1] - p.z);
          const step = Math.min(d, p.speed * dt);
          p.turnTo = Math.atan2(to[0] - p.x, to[1] - p.z);
          if (d > 1e-4) {
            p.x += ((to[0] - p.x) / d) * step;
            p.z += ((to[1] - p.z) / d) * step;
          }
          if (d < 0.1) {
            p.route.shift();
            if (!p.route.length) {
              p.route = null;
              if (p.leave) {
                api.drop(id);
                continue;
              }
              p.actor.play?.('Idle_Gun', { fade: 0.3 });
            }
          }
        }
        if (p.turnTo !== undefined) {
          const turn = Math.atan2(Math.sin(p.turnTo - p.yaw), Math.cos(p.turnTo - p.yaw));
          p.yaw += Math.max(-4 * dt, Math.min(4 * dt, turn));
        }
        if (p.actor.root) p.actor.root.visible = p.era === null || eras.includes(p.era);
        p.actor.setPose?.(p.x, p.y, p.z, p.yaw);
        p.actor.update?.(dt);
      }
    },
  };
  return api;
}
