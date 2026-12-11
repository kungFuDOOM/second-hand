/**
 * Tiny synchronous event bus for SECOND HAND combat, health, and HUD feedback.
 * Events used in M1:
 * - 'hit'             { target, targetId, kind, point, normal, isHead, damage, killed, timeline }
 * - 'hitmarker'       { isHead, killed, damage, targetId, kind }
 * - 'kill'            { target, targetId, isHead, timeline, position }
 * - 'playerDamaged'   { amount, absorbed, armor, yaw, worldYaw, health, maxHealth, lowHealth, sourcePos, sourceId, timeline }
 * - 'playerDied'      { health, respawnDelay, timeline }
 * - 'playerRespawned' { health, maxHealth, spawn, timeline }
 * - 'enemyTelegraph'  { enemyId, timeline, position, duration }
 * - 'pickup'          { id, kind, amount, armor, timeline }
 */
export function createEventBus() {
  const listeners = new Map();

  function on(eventName, callback) {
    if (typeof callback !== 'function') return () => {};
    let set = listeners.get(eventName);
    if (!set) {
      set = new Set();
      listeners.set(eventName, set);
    }
    set.add(callback);
    return () => off(eventName, callback);
  }

  function once(eventName, callback) {
    if (typeof callback !== 'function') return () => {};
    const wrapped = (payload) => {
      off(eventName, wrapped);
      callback(payload);
    };
    return on(eventName, wrapped);
  }

  function off(eventName, callback) {
    const set = listeners.get(eventName);
    if (!set) return;
    set.delete(callback);
    if (set.size === 0) {
      listeners.delete(eventName);
    }
  }

  function emit(eventName, payload) {
    const set = listeners.get(eventName);
    if (!set || set.size === 0) return;
    // Snapshot so listeners unsubscribing inside callbacks never skip siblings.
    for (const cb of Array.from(set)) {
      cb(payload);
    }
  }

  function clear(eventName = null) {
    if (eventName === null) {
      listeners.clear();
      return;
    }
    listeners.delete(eventName);
  }

  return {
    on,
    once,
    off,
    emit,
    clear,
  };
}
