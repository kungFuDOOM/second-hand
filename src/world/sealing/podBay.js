/**
 * Playable pod room west of Line 17: the room Holt wakes in. Level extension, runs after the ration
 * corridor (which leaves the doorway open). Uses the same Blender pod bay as the intro, turned so its
 * open side faces the corridor. All collision is simple boxes. The doorway door starts open.
 */
import * as THREE from 'three';
import { createFireSystem } from '../../fx/fireSmoke.js';
import { createKitMaterials, getKitAsset, instantiateKit, mergeSurfaces } from './baseKit.js';

const CENTER_X = -70.0;
const DOOR_X = -66.25;
const DOOR_UP = 2.6;
const BULKHEAD_X = -23.4;
const FIRE = Object.freeze({ x: -67.0, z: 3.65 });

export function buildPodBaySection(ctx) {
  const { root, batcher, addNowSolid, collisionNow, collisionThen, LAYER_NOW } = ctx;
  const room = new THREE.Group();
  room.name = 'sealing-pod-room';
  root.add(room);

  // ---- art: bay local (x, z) maps to world (CENTER_X + z, -x) ----
  // Baked to one mesh for the room and one for the door, to keep the draw calls down.
  const materials = createKitMaterials();
  const lamp = { value: 0 };
  const source = new THREE.Group();
  const bay = instantiateKit('bay', materials);
  bay.group.position.set(CENTER_X, 0, 0);
  bay.group.rotation.y = Math.PI / 2;
  source.add(bay.group);

  const holder = new THREE.Group();
  holder.position.set(CENTER_X - 1.5, 0, 0);
  holder.rotation.y = Math.PI / 2;
  source.add(holder);
  for (const child of getKitAsset('pod')?.children ?? []) {
    if (['PodBase', 'PodFrame', 'PodCables'].includes(child.name)) holder.add(child.clone());
  }
  source.updateMatrixWorld(true);
  const core = [];
  source.traverse((o) => {
    if (o.isMesh && !bay.details.includes(o)) core.push(o);
  });
  const shell = mergeSurfaces({ core, detail: bay.details, lampMaterial: materials.lamp, lamp });
  room.add(shell.mesh);

  // Blast door behind the player: the intro hall's door, scaled to the doorway.
  const hallDoor = instantiateKit('hall', materials).door;
  hallDoor.updateMatrixWorld(true);
  const door = new THREE.Group();
  door.add(mergeSurfaces({ core: hallDoor.children }).mesh);
  door.scale.set(2.3 / 3.4, 2.55 / 3.8, 0.7);
  door.rotation.y = Math.PI / 2;
  door.position.set(DOOR_X, 1.26 + DOOR_UP, 0);
  root.add(door);

  const fire = createFireSystem({ emitters: [{ x: FIRE.x, y: 0.02, z: FIRE.z, size: 0.55 }] });
  room.add(fire.object);
  root.traverse((o) => {
    if (o === room || o === door) o.traverse((c) => c.layers.set(LAYER_NOW));
  });

  // ---- shell: ceiling, outer walls, collision ----
  const solid = (key, x, y, z, w, h, d, id) =>
    addNowSolid(key, x, y, z, w, h, d, { id: `sealing-pod-${id}`, tag: id.startsWith('ceil') ? 'ceiling' : 'wall' }, {
      castShadow: false,
      boxUvScale: 0.34,
    });
  // Floor collision under the kit floor (the slab itself sits just below the plates).
  addNowSolid('nowConcreteDark', -70.55, -0.28, 0, 7.9, 0.5, 9.4, { id: 'sealing-pod-floor', tag: 'floor' }, { castShadow: false });
  collisionNow.addFromCenterSize(-70.55, -0.25, 0, 7.9, 0.5, 9.4, { id: 'sealing-pod-floor-top', tag: 'floor' });
  solid('nowConcreteDark', -70.5, 3.45, 0, 8.4, 0.5, 9.8, 'ceiling');
  solid('nowConcreteDark', -74.35, 1.6, 0, 0.7, 3.2, 9.8, 'wall-w'); // face at x = -74.0
  solid('nowConcreteDark', -70.2, 1.6, 4.75, 7.6, 3.2, 0.6, 'wall-s');
  solid('nowConcreteDark', -70.2, 1.6, -4.75, 7.6, 3.2, 0.6, 'wall-n');
  for (const s of [-1, 1]) solid('nowConcrete', DOOR_X, 1.65, s * 3.65, 0.5, 3.3, 2.1, `wall-e${s}`);
  for (const s of [-1, 1]) {
    batcher.addBox(LAYER_NOW, 'darkSteel', -66.0, 1.3, s * 1.22, 0.12, 2.6, 0.24, { bevel: 0.03 });
    batcher.addBox(LAYER_NOW, 'safetyYellow', -66.0, 0.012, s * 1.22, 0.7, 0.024, 0.12, { castShadow: false });
  }
  batcher.addBox(LAYER_NOW, 'darkSteel', -66.0, 2.66, 0, 0.14, 0.2, 2.68, { bevel: 0.03 });

  // Furniture along the walls, boxes given in bay local (x, z, width, depth, height).
  const furniture = [
    [0, -1.5, 1.6, 1.6, 3.2], // pod
    [-4.25, 1.28, 0.5, 2.5, 2.1], // lockers
    [-4.1, -3.55, 0.8, 0.9, 1.35],
    [4.1, -3.55, 0.8, 0.9, 0.8],
    [4.2, -2.55, 0.65, 0.65, 0.95],
    [-4.2, -2.6, 0.65, 0.65, 0.95],
    [4.15, -0.9, 0.65, 0.8, 0.6],
    [-2.0, -2.8, 1.05, 0.65, 1.6],
    [2.2, -3.75, 1.4, 0.65, 1.6],
    [4.35, 0.78, 0.4, 0.25, 2.9], // side door posts
    [4.35, 2.82, 0.4, 0.25, 2.9],
    [-FIRE.z, FIRE.x - CENTER_X, 0.8, 0.8, 1.0],
  ];
  furniture.forEach(([lx, lz, w, d, h], i) => {
    collisionNow.addFromCenterSize(CENTER_X + lz, h / 2, -lx, d, h, w, { id: `sealing-pod-prop-${i}`, tag: 'cover' });
  });

  // 2411 has no room here: one block over the footprint, so a shift inside is denied.
  collisionThen.addFromCenterSize(-70.4, 1.65, 0, 8.8, 3.3, 10.0, { id: 'sealing-pod-then-block', tag: 'bound' });

  let closed = false;
  let lift = 1; // 1 = open
  let collider = null;
  let time = 0;
  let borrowed = false;
  let highDetail = true;

  function setDoorClosed(next, { immediate = false } = {}) {
    closed = Boolean(next);
    if (closed && !collider) {
      collider = collisionNow.addFromCenterSize(DOOR_X, 1.3, 0, 0.4, 2.6, 2.4, { id: 'sealing-pod-door', tag: 'door' });
    } else if (!closed && collider) {
      collisionNow.removeBox(collider);
      collider = null;
    }
    if (immediate) lift = closed ? 0 : 1;
    door.position.y = 1.26 + DOOR_UP * lift;
  }

  return {
    id: 'sealing-pod',
    group: room,
    door,
    setDoorClosed,
    get doorClosed() {
      return closed;
    },
    tick(dt, player) {
      time += dt;
      lift = THREE.MathUtils.clamp(lift + (closed ? -dt : dt) * 2.2, 0, 1);
      door.position.y = 1.26 + DOOR_UP * lift;
      if (room.visible) fire.update(time);
      lamp.value = Math.sin(time * 6) > 0 ? 4.4 : 0.45;
    },
    /**
     * Called every frame with the world camera. The room is not drawn from beyond the bulkhead, or
     * from the corridor once the door has shut. Returns true while the camera is in the room.
     */
    updateView(camera) {
      const { x, z } = camera.position;
      const inside = x < -65.4 && Math.abs(z) < 6;
      room.visible = inside || (lift > 0 && x < BULKHEAD_X);
      door.visible = x < BULKHEAD_X;
      return inside;
    },
    /** Borrows three pooled lights while the player is inside (no light count change). */
    updateLights(lighting, player) {
      const inside = player.pos.x < -65.2;
      const lights = lighting?.pointLights;
      if (!lights) return;
      if (!inside) {
        if (borrowed) lighting.restorePointLights?.();
        borrowed = false;
        return;
      }
      borrowed = true;
      const set = (i, x, y, z, color, intensity, distance) => {
        const l = lights[i];
        l.position.set(x, y, z);
        l.color.set(color);
        l.intensity = intensity;
        l.distance = distance;
        l.decay = 2;
      };
      set(1, -69.4, 2.85, -0.8, '#8cd4ff', 24, 13);
      set(2, -71.9, 0.9, 0.9, '#1ef2e8', 16, 9);
      set(0, FIRE.x - 0.4, 1.1, FIRE.z - 0.5, '#ff6414', 22 * fire.flicker(time), 12);
    },
    /** Boot warmup: the single room mesh is behind the camera, so force it to draw once. */
    setWarmupVisible(visible) {
      shell.mesh.frustumCulled = !visible;
    },
    setDepthProxy(enabled) {
      shell.setDetail(!enabled && highDetail);
    },
    setQuality(tier) {
      highDetail = tier !== 'Low';
      shell.setDetail(highDetail);
      fire.setDetail(highDetail);
    },
  };
}
