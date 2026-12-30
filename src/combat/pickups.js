import * as THREE from 'three';
import { LAYER_NOW, LAYER_THEN } from '../world/layers.js';
import { AMMO_DROP_TUNING, allocateAmmoPoolSlot, shouldAutoPickupAmmo } from './ammoMath.js';

export { AMMO_DROP_TUNING };

export const ARMOR_PICKUP_TUNING = Object.freeze({
  amount: 25,
  radius: 1.0, // horizontal walk-over distance (m)
  reachY: 1.2, // vertical tolerance, so a plate is not taken from the walkway above
  hoverY: 0.62,
  bobHeight: 0.06,
  bobRate: 2.2,
  spinRate: 0.9,
});

/** A found weapon on its stand: taken by walking over it, and kept from then on. */
export const WEAPON_PICKUP_TUNING = Object.freeze({
  radius: 1.5,
  reachY: 1.2,
  hoverY: 1.02,
  bobHeight: 0.05,
  bobRate: 1.8,
  spinRate: 0.8,
  scale: 1.25,
  beamHeight: 3.0,
});

// Merrow sandbox: north side of the NOW jersey barrier in mid street.
export const MERROW_ARMOR_SPECS = Object.freeze([
  Object.freeze({ id: 'merrow-armor-barrier', timeline: 1, x: 1.4, y: 0.0, z: -3.1 }),
]);

const PLATE_W = 0.46;
const PLATE_H = 0.56;
const _warmupRight = new THREE.Vector3();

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

/** High-visibility bright steel-and-amber ammunition crate texture (1 draw call per box). */
function createAmmoBoxTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.fillStyle = '#d4cbb8';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#2d353c';
  g.fillRect(0, 0, 128, 22);
  g.fillRect(0, 106, 128, 22);
  // Bright brass-gold center band with crisp stencil stripes so it reads in dark interiors and sunlight.
  g.fillStyle = '#f4b942';
  g.fillRect(0, 42, 128, 44);
  g.fillStyle = '#1b2026';
  for (const bx of [32, 60, 88]) {
    g.fillRect(bx, 50, 10, 28);
    g.beginPath();
    g.moveTo(bx, 50);
    g.lineTo(bx + 5, 43);
    g.lineTo(bx + 10, 50);
    g.fill();
  }
  g.strokeStyle = '#fff1b8';
  g.lineWidth = 4;
  g.strokeRect(4, 4, 120, 120);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Column of light over a found weapon: brightest at the floor, with faint clock ticks climbing it. */
function createBeamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  const fade = g.createLinearGradient(0, 128, 0, 0);
  fade.addColorStop(0, 'rgb(150,150,150)');
  fade.addColorStop(0.25, 'rgb(62,62,62)');
  fade.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 128);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const v = Math.round(90 * (1 - i / 6));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(0, 122 - i * 14, 64, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Walk-over armor pickups and pooled soldier ammo drops, each bound to one timeline layer.
 * Every armor plate shares one geometry/material, and every ammo drop box is pre-allocated at load
 * from a fixed pool so combat triggers zero allocations and zero shader compiles.
 */
export function createPickups({ scene, player, weapon = null, audio = null, events = null, createWeaponModel = null } = {}) {
  const root = new THREE.Group();
  root.name = 'pickups';
  scene.add(root);

  const ammoRoot = new THREE.Group();
  ammoRoot.name = 'ammo-drops';
  scene.add(ammoRoot);

  const geometry = createPlateGeometry();
  const texture = createPlateTexture();
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.42,
    metalness: 0.3,
    emissive: '#2f7fd6',
    emissiveIntensity: 0.3,
  });

  const ammoGeometry = new THREE.BoxGeometry(0.42, 0.26, 0.3);
  const ammoTexture = createAmmoBoxTexture();
  const ammoMaterial = new THREE.MeshStandardMaterial({
    map: ammoTexture,
    roughness: 0.34,
    metalness: 0.26,
    emissive: '#e69d24',
    emissiveIntensity: 0.85,
  });

  // Found weapons share one column and one floor ring; both are light, so they stay out of the AO pass.
  const beamGeometry = new THREE.CylinderGeometry(0.42, 0.42, WEAPON_PICKUP_TUNING.beamHeight, 20, 1, true);
  beamGeometry.translate(0, WEAPON_PICKUP_TUNING.beamHeight / 2, 0);
  const ringGeometry = new THREE.RingGeometry(0.52, 0.6, 40);
  ringGeometry.rotateX(-Math.PI / 2);
  ringGeometry.translate(0, 0.03, 0);
  const beamTexture = createBeamTexture();
  const glow = { color: new THREE.Color(1.9, 1.05, 0.28), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false };
  const beamMaterial = new THREE.MeshBasicMaterial({ ...glow, map: beamTexture, opacity: 0.8 });
  const ringMaterial = new THREE.MeshBasicMaterial({ ...glow, opacity: 0.9 });

  const items = [];
  const ammoDrops = [];
  let clock = 0;
  let warming = false;

  function createMesh(layer) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.layers.set(layer);
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  }

  // Shared layer 0 copies shown only while the renderer warms up.
  const warmupMesh = createMesh(0);
  const ammoWarmupMesh = new THREE.Mesh(ammoGeometry, ammoMaterial);
  ammoWarmupMesh.layers.set(0);
  ammoWarmupMesh.visible = false;
  ammoRoot.add(ammoWarmupMesh);

  for (let i = 0; i < AMMO_DROP_TUNING.poolSize; i++) {
    const mesh = new THREE.Mesh(ammoGeometry, ammoMaterial);
    mesh.name = `ammo-drop-${i}`;
    mesh.layers.set(LAYER_THEN);
    mesh.visible = false;
    ammoRoot.add(mesh);
    ammoDrops.push({
      id: `ammo-drop-${i}`,
      kind: 'ammo',
      active: false,
      timeline: 0,
      x: 0,
      y: 0,
      z: 0,
      ttl: 0,
      phase: i * 1.13,
      mesh,
    });
  }

  /** The gun turning over a lit ring, in a column of light. */
  function createWeaponStand(weaponId, layer) {
    const stand = new THREE.Group();
    const gun = createWeaponModel?.(weaponId) ?? new THREE.Mesh(ammoGeometry, ammoMaterial);
    gun.scale.setScalar(WEAPON_PICKUP_TUNING.scale);
    const beam = new THREE.Mesh(beamGeometry, beamMaterial);
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    stand.add(gun, beam, ring);
    for (const o of [beam, ring]) o.userData.skipAO = true;
    stand.traverse((o) => o.layers.set(layer));
    stand.visible = false;
    root.add(stand);
    return { stand, gun, ring };
  }

  function syncMesh(item, i) {
    if (item.kind === 'weapon') {
      const w = WEAPON_PICKUP_TUNING;
      item.mesh.visible = item.available;
      item.mesh.position.set(item.x, item.y, item.z);
      item.gun.position.y = w.hoverY + Math.sin(clock * w.bobRate) * w.bobHeight;
      item.gun.rotation.set(0.16, clock * w.spinRate, 0);
      item.ring.scale.setScalar(1 + 0.12 * Math.sin(clock * 3.1));
      return;
    }
    const t = ARMOR_PICKUP_TUNING;
    item.mesh.visible = item.available;
    item.mesh.position.set(item.x, item.y + t.hoverY + Math.sin(clock * t.bobRate + i) * t.bobHeight, item.z);
    item.mesh.rotation.y = clock * t.spinRate + i;
  }

  function syncAmmoMesh(drop) {
    const t = AMMO_DROP_TUNING;
    drop.mesh.visible = drop.active;
    if (!drop.active) return;
    drop.mesh.position.set(
      drop.x,
      drop.y + t.hoverY + Math.sin(clock * t.bobRate + drop.phase) * t.bobHeight,
      drop.z
    );
    drop.mesh.rotation.y = clock * t.spinRate + drop.phase;
    // Gentle scale pulse in the final 5 seconds before despawning (zero material swaps).
    if (drop.ttl > 0 && drop.ttl < 5) {
      const s = 0.88 + 0.14 * Math.sin(drop.ttl * 14);
      drop.mesh.scale.setScalar(s);
    } else if (drop.mesh.scale.x !== 1) {
      drop.mesh.scale.setScalar(1);
    }
  }

  function spawnAmmoDrop(x, y = 0, z = 0, timeline = 0) {
    const slot = allocateAmmoPoolSlot(ammoDrops);
    if (!slot) return null;
    const tl = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    slot.active = true;
    slot.timeline = tl;
    slot.x = Number(x) || 0;
    slot.y = Number(y) || 0;
    slot.z = Number(z) || 0;
    slot.ttl = AMMO_DROP_TUNING.despawnSeconds;
    slot.mesh.layers.set(tl === 1 ? LAYER_NOW : LAYER_THEN);
    slot.mesh.scale.setScalar(1);
    syncAmmoMesh(slot);
    return slot;
  }

  /** What was dropped on something that moves goes with it. `test(drop)` says which. */
  function carryAmmoDrops(dx, dy, dz, test) {
    for (const d of ammoDrops) {
      if (!d.active || !test(d)) continue;
      d.x += dx;
      d.y += dy;
      d.z += dz;
      syncAmmoMesh(d);
    }
  }

  function clearAmmoDrops() {
    for (let i = 0; i < ammoDrops.length; i++) {
      const drop = ammoDrops[i];
      drop.active = false;
      drop.ttl = 0;
      drop.mesh.visible = false;
      drop.mesh.scale.setScalar(1);
    }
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

  /**
   * A found weapon, in `groupId` like the armor of its level. It is on show only while the player does not
   * carry that weapon yet, so a replay or a respawn never hands it out twice.
   */
  function addWeapon(groupId, spec, { active = true } = {}) {
    const timeline = spec.timeline === 1 ? 1 : 0;
    const { stand, gun, ring } = createWeaponStand(spec.weapon, timeline === 1 ? LAYER_NOW : LAYER_THEN);
    const item = {
      id: spec.id,
      groupId,
      kind: 'weapon',
      weapon: spec.weapon,
      timeline,
      x: spec.x,
      y: spec.y ?? 0,
      z: spec.z,
      active: Boolean(active),
      taken: false,
      get available() {
        return this.active && !this.taken && !weapon?.unlocked?.includes(this.weapon);
      },
      mesh: stand,
      gun,
      ring,
    };
    items.push(item);
    syncMesh(item, items.length - 1);
    return item;
  }

  const within = (item, { radius, reachY }) =>
    Boolean(player) &&
    !player.dead &&
    Math.hypot(player.pos.x - item.x, player.pos.z - item.z) <= radius &&
    Math.abs(player.pos.y - item.y) <= reachY;

  function takeWeapon(item, i) {
    if (!weapon?.unlock?.(item.weapon)) return;
    item.taken = true;
    syncMesh(item, i);
    audio?.playWeaponPickup?.();
    events?.emit('pickup', { id: item.id, kind: 'weapon', weapon: item.weapon, amount: 1, timeline: item.timeline });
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
    clearAmmoDrops();
  }

  function tick(dt, activeTimeline = 0) {
    if (dt <= 0 || warming) return;
    clock += dt;
    const tl = activeTimeline === 1 || activeTimeline === 'NOW' ? 1 : 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'weapon' && item.mesh.visible !== item.available) syncMesh(item, i);
      if (!item.available || item.timeline !== tl) continue;
      syncMesh(item, i);
      if (item.kind === 'weapon') {
        if (within(item, WEAPON_PICKUP_TUNING)) takeWeapon(item, i);
        continue;
      }
      if (!within(item, ARMOR_PICKUP_TUNING)) continue;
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

    for (let i = 0; i < ammoDrops.length; i++) {
      const drop = ammoDrops[i];
      if (!drop.active) continue;
      drop.ttl -= dt;
      if (drop.ttl <= 0) {
        drop.active = false;
        drop.ttl = 0;
        drop.mesh.visible = false;
        continue;
      }
      if (drop.timeline !== tl) continue;
      syncAmmoMesh(drop);
      if (!player || player.dead || !weapon?.addReserve) continue;
      if (!shouldAutoPickupAmmo(player.pos, drop, tl)) continue;
      const res = weapon.addReserve({
        smg: AMMO_DROP_TUNING.smgAmount,
        pistol: AMMO_DROP_TUNING.pistolAmount,
      });
      if (res.total <= 0) continue;
      drop.active = false;
      drop.ttl = 0;
      drop.mesh.visible = false;
      audio?.playAmmoPickup?.();
      events?.emit('pickup', {
        id: drop.id,
        kind: 'ammo',
        smg: res.smgAdded,
        pistol: res.pistolAdded,
        shotgun: res.shotgunAdded ?? 0,
        carbine: res.carbineAdded ?? 0,
        rail: res.railAdded ?? 0,
        arc: res.arcAdded ?? 0,
        launcher: res.launcherAdded ?? 0,
        lance: res.lanceAdded ?? 0,
        amount: res.total,
        timeline: drop.timeline,
      });
    }
  }

  let weaponWarmup = null;
  function setWarmupVisible(visible, camera = null) {
    warming = Boolean(visible);
    // One of each found gun on the shared layer: their materials are lit differently here than in the hands.
    if (warming && camera && !weaponWarmup) {
      weaponWarmup = ['shotgun', 'carbine'].map((id) => createWeaponStand(id, 0).stand);
    }
    weaponWarmup?.forEach((stand, i) => {
      stand.visible = warming;
      if (!warming || !camera) return;
      camera.getWorldDirection(stand.position).multiplyScalar(3).add(camera.position);
      stand.position.y -= 1;
      stand.position.x += i * 0.4;
    });
    if (!warming && weaponWarmup) {
      for (const stand of weaponWarmup) root.remove(stand);
      weaponWarmup = null;
    }
    warmupMesh.visible = warming;
    ammoWarmupMesh.visible = warming;
    if (warming && camera) {
      camera.updateMatrixWorld(true);
      camera.getWorldDirection(warmupMesh.position).multiplyScalar(2.2).add(camera.position);
      _warmupRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      ammoWarmupMesh.position.copy(warmupMesh.position).addScaledVector(_warmupRight, 0.45);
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

  function getAmmoDrops() {
    const out = [];
    for (let i = 0; i < ammoDrops.length; i++) {
      const d = ammoDrops[i];
      if (!d.active) continue;
      out.push({
        id: d.id,
        kind: d.kind,
        active: d.active,
        timeline: d.timeline,
        x: d.x,
        y: d.y,
        z: d.z,
        ttl: Number(d.ttl.toFixed(2)),
        visible: d.mesh.visible,
      });
    }
    return out;
  }

  const unsubKill = events?.on?.('kill', (ev) => {
    if (!ev?.position) return;
    spawnAmmoDrop(ev.position.x, ev.position.y ?? 0, ev.position.z, ev.timeline ?? 0);
  });

  function dispose() {
    unsubKill?.();
    scene.remove(root);
    scene.remove(ammoRoot);
    geometry.dispose();
    material.dispose();
    texture.dispose();
    ammoGeometry.dispose();
    ammoMaterial.dispose();
    ammoTexture.dispose();
    beamGeometry.dispose();
    ringGeometry.dispose();
    beamMaterial.dispose();
    ringMaterial.dispose();
    beamTexture.dispose();
    items.length = 0;
    ammoDrops.length = 0;
  }

  function setSealedView(sealed, { inPodRoom = sealed } = {}) {
    root.visible = !sealed;
    ammoRoot.visible = !inPodRoom;
  }

  addGroup('merrow', MERROW_ARMOR_SPECS);

  return {
    items,
    ammoDrops,
    addGroup,
    addWeapon,
    setGroupActive,
    resetGroup,
    resetAll,
    spawnAmmoDrop,
    clearAmmoDrops,
    carryAmmoDrops,
    getAmmoDrops,
    tick,
    setWarmupVisible,
    setSealedView,
    getList,
    dispose,
  };
}
