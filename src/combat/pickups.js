import * as THREE from 'three';
import { LAYER_NOW, LAYER_THEN } from '../world/levelMerrow.js';

export const ARMOR_PICKUP_TUNING = Object.freeze({
  amount: 25,
  radius: 1.0, // horizontal walk-over distance (m)
  reachY: 1.2, // vertical tolerance, so a plate is not taken from the walkway above
  hoverY: 0.62,
  bobHeight: 0.06,
  bobRate: 2.2,
  spinRate: 0.9,
});

// Merrow sandbox: north side of the NOW jersey barrier in mid street.
export const MERROW_ARMOR_SPECS = Object.freeze([
  Object.freeze({ id: 'merrow-armor-barrier', timeline: 1, x: 1.4, y: 0.0, z: -3.1 }),
]);

const PLATE_W = 0.46;
const PLATE_H = 0.56;

/** Chest plate outline, extruded and bevelled, with UVs mapped 0..1 across the face. */
function createPlateGeometry() {
  const w = PLATE_W / 2;
  const h = PLATE_H / 2;
  const s = new THREE.Shape();
  s.moveTo(-w * 0.66, h);
  s.lineTo(-w * 0.42, h);
  s.lineTo(-w * 0.26, h * 0.86);
  s.lineTo(w * 0.26, h * 0.86);
  s.lineTo(w * 0.42, h);
  s.lineTo(w * 0.66, h);
  s.lineTo(w, h * 0.55);
  s.lineTo(w * 0.94, -h * 0.5);
  s.lineTo(w * 0.5, -h);
  s.lineTo(-w * 0.5, -h);
  s.lineTo(-w * 0.94, -h * 0.5);
  s.lineTo(-w, h * 0.55);
  s.closePath();
  const geom = new THREE.ExtrudeGeometry(s, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -0.025);
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / (PLATE_W + 0.04) + 0.5, pos.getY(i) / (PLATE_H + 0.04) + 0.5);
  }
  return geom;
}

/** Pale steel face with a blue band and chevrons, so one textured draw call reads as a plate. */
function createPlateTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.fillStyle = '#dce8f2';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#2f78c4';
  g.fillRect(0, 50, 128, 30);
  g.strokeStyle = '#eef7ff';
  g.lineWidth = 6;
  for (const x of [46, 64, 82]) {
    g.beginPath();
    g.moveTo(x - 8, 58);
    g.lineTo(x, 72);
    g.lineTo(x + 8, 58);
    g.stroke();
  }
  g.fillStyle = '#7d93a8';
  for (const [x, y] of [[24, 36], [104, 36], [30, 100], [98, 100]]) {
    g.beginPath();
    g.arc(x, y, 4, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Walk-over armor pickups in groups, each bound to one timeline layer like the enemies.
 * Groups are switched on and refilled by the mission; every plate shares one geometry and one
 * MeshStandardMaterial, drawn once during warmup so nothing compiles at runtime.
 */
export function createPickups({ scene, player, audio = null, events = null } = {}) {
  const root = new THREE.Group();
  root.name = 'pickups';
  scene.add(root);

  const geometry = createPlateGeometry();
  const texture = createPlateTexture();
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.42,
    metalness: 0.3,
    emissive: '#2f7fd6',
    emissiveIntensity: 0.3,
  });

  const items = [];
  let clock = 0;
  let warming = false;

  function createMesh(layer) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.layers.set(layer);
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  }

  // Shared layer 0 copy shown only while the renderer warms up.
  const warmupMesh = createMesh(0);

  function syncMesh(item, i) {
    const t = ARMOR_PICKUP_TUNING;
    item.mesh.visible = item.available;
    item.mesh.position.set(item.x, item.y + t.hoverY + Math.sin(clock * t.bobRate + i) * t.bobHeight, item.z);
    item.mesh.rotation.y = clock * t.spinRate + i;
  }

  function addGroup(groupId, specs, { active = true } = {}) {
    for (const spec of specs) {
      const timeline = spec.timeline === 1 ? 1 : 0;
      const item = {
        id: spec.id,
        groupId,
        kind: 'armor',
        timeline,
        x: spec.x,
        y: spec.y ?? 0,
        z: spec.z,
        active: Boolean(active),
        taken: false,
        get available() {
          return this.active && !this.taken;
        },
        mesh: createMesh(timeline === 1 ? LAYER_NOW : LAYER_THEN),
      };
      items.push(item);
      syncMesh(item, items.length - 1);
    }
  }

  function forGroup(groupId, fn) {
    for (let i = 0; i < items.length; i++) {
      if (groupId !== null && items[i].groupId !== groupId) continue;
      fn(items[i]);
      syncMesh(items[i], i);
    }
  }

  function setGroupActive(groupId, active) {
    forGroup(groupId, (item) => {
      item.active = Boolean(active);
    });
  }

  /** Puts taken plates of a group back, optionally switching the group on or off too. */
  function resetGroup(groupId, { active = null } = {}) {
    forGroup(groupId, (item) => {
      item.taken = false;
      if (active !== null) item.active = Boolean(active);
    });
  }

  function resetAll() {
    resetGroup(null);
  }

  function tick(dt, activeTimeline = 0) {
    if (dt <= 0 || warming) return;
    clock += dt;
    const tl = activeTimeline === 1 || activeTimeline === 'NOW' ? 1 : 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item.available || item.timeline !== tl) continue;
      syncMesh(item, i);
      if (
        !player ||
        player.dead ||
        Math.hypot(player.pos.x - item.x, player.pos.z - item.z) > ARMOR_PICKUP_TUNING.radius ||
        Math.abs(player.pos.y - item.y) > ARMOR_PICKUP_TUNING.reachY
      ) {
        continue;
      }
      // At full armor the plate stays where it is, for later.
      const gained = player.addArmor(ARMOR_PICKUP_TUNING.amount);
      if (gained <= 0) continue;
      item.taken = true;
      syncMesh(item, i);
      audio?.playArmorPickup?.();
      events?.emit('pickup', {
        id: item.id,
        kind: item.kind,
        amount: Number(gained.toFixed(2)),
        armor: Number(player.armor.toFixed(2)),
        timeline: item.timeline,
      });
    }
  }

  function setWarmupVisible(visible, camera = null) {
    warming = Boolean(visible);
    warmupMesh.visible = warming;
    if (warming && camera) {
      camera.updateMatrixWorld(true);
      camera.getWorldDirection(warmupMesh.position).multiplyScalar(2.2).add(camera.position);
    }
  }

  function getList() {
    return items.map(({ id, groupId, kind, timeline, x, y, z, active, taken, mesh }) => ({
      id,
      groupId,
      kind,
      timeline,
      x,
      y,
      z,
      active,
      taken,
      visible: mesh.visible,
      layerMask: mesh.layers.mask,
    }));
  }

  function dispose() {
    scene.remove(root);
    geometry.dispose();
    material.dispose();
    texture.dispose();
    items.length = 0;
  }

  function setSealedView(sealed) {
    root.visible = !sealed;
  }

  addGroup('merrow', MERROW_ARMOR_SPECS);

  return {
    items,
    addGroup,
    setGroupActive,
    resetGroup,
    resetAll,
    tick,
    setWarmupVisible,
    setSealedView,
    getList,
    dispose,
  };
}
