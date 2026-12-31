/**
 * Level 8 stub: a small lit room with a floor in both eras and an exit that shows the end card.
 * World origin x = 6400.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../world/collision.js';
import { LAYER_NOW, LAYER_THEN } from '../world/layers.js';

export const ORIGIN_X = 6400;

const ZONES = Object.freeze(['l8-room']);

function roomLights() {
  const points = [
    { position: [ORIGIN_X + 4, 2.6, 0], color: '#ffd8a0', intensity: 10, distance: 14, decay: 2 },
    { position: [ORIGIN_X + 10, 2.6, 0], color: '#cfe8ff', intensity: 8, distance: 12, decay: 2 },
    { position: [ORIGIN_X + 4, 2.6, -4], color: '#ffe0b0', intensity: 6, distance: 10, decay: 2 },
    { position: [ORIGIN_X + 10, 2.6, 4], color: '#d0f0ff', intensity: 6, distance: 10, decay: 2 },
  ];
  const zone = { indoor: true, keyIntensity: 1.4, hemiIntensity: 0.55, envIntensity: 0.4, fogDensity: 0.012, points };
  return { now: { 'l8-room': zone }, then: { 'l8-room': { ...zone, keyIntensity: 1.8 } }, air: 'lab' };
}

function addBox(root, world, layer, mat, x0, y0, z0, x1, y1, z1, tag = 'solid') {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)),
    mat,
  );
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  mesh.layers.set(layer);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  world.addBox(x0, y0, z0, x1, y1, z1, { tag });
  return mesh;
}

export default {
  id: 'garrick',
  scenes: {},
  zones: ZONES,
  zoneFor() {
    return 'l8-room';
  },
  lights: roomLights(),
  character: 'garrick',
  loadout: () => ['provost'],
  endings: { 'l8-outro': { step: 'exit', scene: null, at: [ORIGIN_X + 12, 0, 0] } },
  async build(ctx) {
    const { scene, progress, yieldFrame } = ctx;
    progress?.(0.4, 'Opening the room...');
    await yieldFrame?.();
    const root = new THREE.Group();
    root.name = 'pack-garrick';
    const then = new CollisionWorld('garrick-then');
    const now = new CollisionWorld('garrick-now');
    const thenMat = new THREE.MeshStandardMaterial({ color: '#8a6a42', roughness: 0.78, metalness: 0.08 });
    const nowMat = new THREE.MeshStandardMaterial({ color: '#5a6168', roughness: 0.7, metalness: 0.18 });
    const x0 = ORIGIN_X;
    const x1 = ORIGIN_X + 16;
    for (const [world, layer, mat] of [[then, LAYER_THEN, thenMat], [now, LAYER_NOW, nowMat]]) {
      addBox(root, world, layer, mat, x0, -0.3, -6, x1, 0, 6, 'floor');
      addBox(root, world, layer, mat, x0, 0, -6.3, x1, 3.2, -6, 'wall');
      addBox(root, world, layer, mat, x0, 0, 6, x1, 3.2, 6.3, 'wall');
      addBox(root, world, layer, mat, x0 - 0.3, 0, -6, x0, 3.2, 6, 'wall');
      addBox(root, world, layer, mat, x1, 0, -6, x1 + 0.3, 3.2, 6, 'wall');
    }
    scene.add(root);
    const spawn = { x: ORIGIN_X + 3, y: 0, z: 0, yaw: -Math.PI / 2, pitch: 0 };
    const exit = { x: ORIGIN_X + 13.2, z: 0 };
    const level = {
      id: 'garrick',
      root,
      collision: { then, now },
      spawn,
      bounds: { minX: x0, maxX: x1, minZ: -6, maxZ: 6, lidY: 3.2 },
      fogVolumes: [],
      setVisible(on) {
        root.visible = Boolean(on);
      },
      setQuality() {},
      setWarmupVisible() {},
      tick() {},
      dispose() {
        scene.remove(root);
        thenMat.dispose();
        nowMat.dispose();
        root.traverse((o) => o.geometry?.dispose?.());
      },
    };
    let active = false;
    let ended = false;
    const mission = {
      get isActive() {
        return active;
      },
      get state() {
        return { missionId: 'garrick', stepId: ended ? 'exit' : 'room', stepIndex: ended ? 1 : 0 };
      },
      getState() {
        return this.state;
      },
      start() {
        active = true;
        ended = false;
        ctx.hud?.setObjective?.('Walk to the far door');
        ctx.deps.lighting?.setZone?.('l8-room');
        return this.state;
      },
      stop() {
        active = false;
        return this.state;
      },
      skipTo() {
        return { ok: true, state: this.state };
      },
      handleRespawn() {
        return false;
      },
      clearCheckpoint() {},
      tick(_dt, cmd) {
        if (!active || ended || !cmd) return;
        const p = ctx.deps.player.pos;
        if (Math.hypot(p.x - exit.x, p.z - exit.z) < 1.4) {
          ended = true;
          ctx.deps.onComplete?.({ seconds: 1, kills: 0, shifts: 0, deaths: 0 });
        }
      },
      dispose() {
        active = false;
      },
    };
    return {
      level,
      mission,
      setVisible: (on) => level.setVisible(on),
      setTimeline() {},
      setQuality() {},
      setWarmupVisible() {},
      dispose() {
        mission.dispose();
        level.dispose();
      },
    };
  },
};
