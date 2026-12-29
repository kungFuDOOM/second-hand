/**
 * What the Breach-40 looks and sounds like out in the world: shells on their arc, the burst, its light. Made with the
 * level (combat/pursuit.js holds it) and handed to weapon.js through `setExtraTargets`, so a level without a launcher
 * has none of it.
 */
import * as THREE from 'three';
import { SHELL_TUNING } from '../combat/grenades.js';
import { createLauncherAudio } from '../combat/launcherAudio.js';

const LAYERS = [1, 2]; // era -> three.js layer
const DRIFT_SECONDS = 0.2; // the shell leaves the muzzle and slides onto the line of sight
const FLASH_SECONDS = 0.34;

export function createLauncherKit({ scene, audio, transitFx = null, fx = null, settings = null, getTimeline = () => 1 }) {
  const root = new THREE.Group();
  root.name = 'breach-shells';
  scene.add(root);
  const body = new THREE.CapsuleGeometry(0.045, 0.085, 4, 12).rotateX(Math.PI / 2);
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#c08a2c', roughness: 0.45, metalness: 0.5, emissive: '#ff7a1e', emissiveIntensity: 1.3 });
  // A tail of hot gas: a long thin cone, brightest at the base.
  const tail = new THREE.ConeGeometry(0.05, 1.5, 8, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.78);
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.0, 0.3), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
  const meshes = Array.from({ length: SHELL_TUNING.pool }, () => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(body, bodyMat);
    const t = new THREE.Mesh(tail, tailMat);
    t.userData.skipAO = true;
    g.add(b, t);
    g.visible = false;
    root.add(g);
    return { g, t, layer: -1 };
  });
  const sound = createLauncherAudio({ audio });
  const _at = new THREE.Vector3();
  const _look = new THREE.Vector3();
  const flash = { left: 0, pos: new THREE.Vector3(), timeline: 1 };
  let lighting = null;
  let camera = null;
  let warming = false;

  return {
    root,
    sound,
    /** The pooled blast light and the ears of the player, once the mission knows them. */
    bind(deps) {
      lighting = deps.lighting ?? null;
      camera = deps.camera ?? null;
    },
    /** World point the shell is seen to leave from: low and right of the eye, where the barrel is. */
    muzzle(out) {
      if (!camera) return null;
      return out.set(0.13, -0.1, -0.62).applyMatrix4(camera.matrixWorld);
    },
    fireSound: () => sound.fire(),
    reloadBeat: (event) => sound.reloadBeat(event),
    drawShells(shells, dt) {
      if (warming) return;
      for (let i = 0; i < meshes.length; i++) {
        const s = shells[i];
        const m = meshes[i];
        const on = Boolean(s?.active);
        if (m.g.visible !== on) m.g.visible = on;
        if (!on) continue;
        if (m.layer !== s.timeline) {
          m.layer = s.timeline;
          m.g.traverse((o) => o.layers.set(LAYERS[s.timeline]));
        }
        const k = Math.max(0, 1 - s.age / DRIFT_SECONDS);
        m.g.position.set(s.pos.x + s.offset.x * k, s.pos.y + s.offset.y * k, s.pos.z + s.offset.z * k);
        m.g.lookAt(_look.copy(m.g.position).add(_at.set(s.vel.x, s.vel.y, s.vel.z)));
        m.t.scale.z = Math.min(1, s.age * 9);
      }
      if (flash.left > 0) {
        flash.left = Math.max(0, flash.left - dt);
        const f = flash.left / FLASH_SECONDS;
        const gain = settings?.state?.reducedFlash ? 0.3 : 1;
        lighting?.setBlastLight?.(flash.left > 0 && getTimeline() === flash.timeline ? flash.pos : null, f * f * 0.85 * gain, '#ff9448');
      }
    },
    explode(pos, normal, timeline, { seen = true, solid = false, scale = 1 } = {}) {
      transitFx?.burst?.('explosion', pos, { timeline, normal, scale });
      transitFx?.burst?.('debris', pos, { timeline, normal, scale });
      if (solid) fx?.spawnShot?.({ hitPoint: null, timeline, muzzle: false });
      if (!seen) return;
      audio?.playExplosion?.(pos, { size: 0.75 * scale });
      const d = camera ? camera.position.distanceTo(pos) : 12;
      sound.explode(Math.max(0, 1 - d / 60));
      flash.left = FLASH_SECONDS;
      flash.pos.copy(pos);
      flash.pos.y += 0.6;
      flash.timeline = timeline;
    },
    setWarmupVisible(on, cam) {
      warming = Boolean(on);
      const { g, t } = meshes[0];
      g.visible = warming;
      if (!warming) return;
      meshes[0].layer = -1;
      g.traverse((o) => o.layers.set(0));
      t.scale.z = 1;
      if (cam) g.position.set(0, 0, -3).applyMatrix4(cam.matrixWorld);
    },
    clear() {
      for (const m of meshes) m.g.visible = false;
      if (flash.left > 0) lighting?.setBlastLight?.(null, 0);
      flash.left = 0;
    },
    dispose() {
      this.clear();
      scene.remove(root);
      body.dispose();
      tail.dispose();
      bodyMat.dispose();
      tailMat.dispose();
      sound.dispose();
    },
  };
}
