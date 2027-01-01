/**
 * Linked soldiers, one in each era. Alone each half takes 15 percent of any damage; hit both inside half a second
 * and the link breaks: the breaking hits count in full, and so does everything after them.
 */
import * as THREE from 'three';
import { LAYER_SHARED } from '../world/layers.js';
import { eraLink } from '../world/shift.js';

export const PAIR_SHARE = 0.15;
const JOINTS = 40;
const _side = new THREE.Vector3();
const _along = new THREE.Vector3();
const _at = new THREE.Vector3();
const _view = new THREE.Vector3();

export function createPairs({ enemies = null, weapon = null, windowSeconds = 0.5, events = null, link: shared = eraLink } = {}) {
  const links = [];
  const root = shared.scene ?? enemies?.root?.parent ?? null;
  // The settings of the soldiers' aim laser, so it shares that program, which every level has warmed.
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.5, 1.15, 0.7),
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const spare = [];
  let clock = 0;
  let filtering = false;

  const gone = (body) => !body || body.active === false || body.state === 'DEAD' || body.health <= 0;
  const rowOf = (body) => links.find((row) => row.a.body === body || row.b.body === body);
  const sides = (row, body) => (row.a.body === body ? [row.a, row.b] : [row.b, row.a]);
  const recent = (half) => clock - half.hitAt <= windowSeconds + 1e-6;

  /** What a hit on `body` is worth now. Changes nothing, so it may be asked twice about one hit. */
  function share(body, amount) {
    const row = rowOf(body);
    return !row || recent(sides(row, body)[1]) ? amount : amount * PAIR_SHARE;
  }

  function ribbon() {
    if (spare.length) return spare.pop();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(JOINTS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(JOINTS * 6), 3)); // unlit, but the laser has them
    const index = [];
    for (let i = 0; i < JOINTS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'pair-link';
    mesh.layers.set(LAYER_SHARED); // seen from both eras
    mesh.frustumCulled = false;
    mesh.userData.skipAO = true;
    root?.add(mesh); // with no area yet: it draws nothing, but the loading card's warm frames compile it
    return mesh;
  }
  if (root) for (let i = 0; i < 4; i++) spare.push(ribbon());

  function half(body) {
    const own = Object.hasOwn(body, 'hit') ? body.hit : null;
    const hit = body.hit;
    const h = { body, hitAt: -Infinity, owed: 0, last: null, shiver: 0 };
    // Every kind of damage ends here, so this is where a hit is noticed.
    body.hit = (point, normal, damage, ...rest) => {
      const row = rowOf(body);
      if (!row) return hit.call(body, point, normal, damage, ...rest);
      const other = sides(row, body)[1];
      const breaks = recent(other);
      const dealt = weapon ? damage : share(body, damage);
      const result = hit.call(body, point, normal, dealt, ...rest);
      if (!result?.hit) return result;
      if (breaks) {
        snap(row, h, other);
        return result;
      }
      if (!recent(h)) h.owed = 0;
      h.hitAt = clock;
      h.owed += dealt / PAIR_SHARE - dealt;
      h.last = [point?.clone?.() ?? point, normal?.clone?.() ?? normal, ...rest];
      h.shiver = 1;
      if (gone(body)) unlink(row.a.body, row.b.body);
      return result;
    };
    h.restore = () => {
      if (own) body.hit = own;
      else delete body.hit;
    };
    return h;
  }

  function release(row) {
    links.splice(links.indexOf(row), 1);
    row.a.restore();
    row.b.restore();
    row.mesh.visible = false;
    spare.push(row.mesh);
    if (!links.length && filtering) {
      filtering = false;
      weapon?.setDamageFilter?.(null);
    }
  }

  /** The link breaks: the hit that opened the window is paid out in full as well. */
  function snap(row, hitNow, before) {
    release(row);
    const { body, owed, last } = before;
    if (owed > 0 && !gone(body)) {
      const [point, normal, isHead, from] = last;
      const result = body.hit(point, normal, Math.round(owed), isHead, from);
      if (result?.killed) {
        (events ?? shared.events)?.emit?.('kill', { target: body, targetId: body.id, isHead: Boolean(isHead), timeline: body.timeline, position: { x: body.pos.x, y: body.pos.y, z: body.pos.z } });
      }
    }
    shared.tones?.chord();
    shared.audio?.playKillConfirm?.();
    for (const h of [hitNow, before]) h.body.stagger?.(0.6);
    row.onBreak?.(row.a.body, row.b.body);
  }

  function unlink(a, b) {
    const row = links.find((r) => (r.a.body === a && r.b.body === b) || (r.a.body === b && r.b.body === a));
    if (row) release(row);
    return Boolean(row);
  }

  function draw(row) {
    const { mesh, a, b } = row;
    const from = a.body.pos;
    const to = b.body.pos;
    const { array } = mesh.geometry.attributes.position;
    _along.subVectors(to, from);
    const eye = shared.player?.pos;
    if (eye) _view.set((from.x + to.x) / 2 - eye.x, 0, (from.z + to.z) / 2 - eye.z);
    else _view.set(0, 0, 1);
    _side.crossVectors(_along, _view).normalize();
    if (_side.lengthSq() < 0.5) _side.set(0, 1, 0);
    for (let i = 0; i < JOINTS; i++) {
      const k = i / (JOINTS - 1);
      const free = Math.sin(k * Math.PI);
      const shake = (a.shiver * (1 - k) + b.shiver * k) * Math.sin(clock * 70 + i * 0.95) * 0.2 + Math.sin(clock * 3 + i * 0.35) * 0.03;
      _at.copy(from).addScaledVector(_along, k);
      _at.y += 1.15 - free * Math.min(0.5, _along.length() * 0.04);
      _at.addScaledVector(_side, shake * free);
      const wide = 0.018 + 0.016 * Math.max(a.shiver, b.shiver);
      for (const s of [0, 1]) {
        const o = (i * 2 + s) * 3;
        const w = s ? wide : -wide;
        array[o] = _at.x + _side.x * w;
        array[o + 1] = _at.y + _side.y * w;
        array[o + 2] = _at.z + _side.z * w;
      }
    }
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.visible = true;
  }

  return {
    windowSeconds,
    link(a, b, { onBreak } = {}) {
      if (!a?.hit || !b?.hit || a === b || rowOf(a) || rowOf(b)) return false;
      links.push({ a: half(a), b: half(b), onBreak, mesh: ribbon() });
      if (weapon?.setDamageFilter && !filtering) {
        filtering = true;
        weapon.setDamageFilter(({ body, amount }) => share(body, amount));
      }
      return true;
    },
    unlink,
    isLinked: (body) => Boolean(rowOf(body)),
    tick(dt) {
      clock += dt;
      for (const mesh of spare) mesh.visible = false;
      for (const row of [...links]) {
        // One half dead or taken away frees the other, so no pair can hold a level up.
        if (gone(row.a.body) || gone(row.b.body)) {
          release(row);
          continue;
        }
        for (const h of [row.a, row.b]) h.shiver = Math.max(0, h.shiver - dt * 2.2);
        draw(row);
      }
    },
    reset() {
      for (const row of [...links]) release(row);
    },
    dispose() {
      for (const row of [...links]) release(row);
      for (const mesh of spare.splice(0)) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      material.dispose();
    },
    get size() {
      return links.length;
    },
  };
}
