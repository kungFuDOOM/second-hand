import * as THREE from 'three';
import { LAYER_SHARED } from './layers.js';
import { eraLink } from './shift.js';
import { BLEED_TUNING, createBleedVoice, createEraDiff, createPushback, nearestThreat } from './shiftBleed.js';

const ERA_COLOR = [new THREE.Color(0.95, 0.56, 0.2), new THREE.Color(0.24, 0.72, 0.86)]; // THEN, NOW
const PEAK = Object.freeze({ path: 0.34, gap: 0.24, cover: 0.24, threat: 0.3 });
const REACH = 3; // a long wall or floor is outlined only this far to each side

/**
 * The seam between the eras showing through: faint outlines, in the colour of the other era, of what
 * stands there and not here, with a low ring when one first comes near; and the pushback on hurried
 * shifts. Three pooled line meshes with the same shader as the denial outline.
 */
export function createShiftBleed({ scene, player, shift, post, audio, settings, getLevel, getEnemies, getTimeline, isLive }) {
  Object.assign(eraLink, { settings, getEnemies, isLive });
  const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
  const diff = createEraDiff();
  const voice = createBleedVoice();
  const pushback = createPushback();
  const ghosts = Array.from({ length: BLEED_TUNING.maxCues }, (_, i) => {
    const material = new THREE.LineBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const mesh = new THREE.LineSegments(geometry, material);
    mesh.name = `shift-bleed-${i}`;
    mesh.layers.set(LAYER_SHARED);
    mesh.renderOrder = 18;
    mesh.userData.skipAO = true;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, material, key: null, kind: 'path', level: 0, target: 0, phase: i * 2.1 };
  });
  let probeTimer = 0;
  let clock = 0;
  let cues = [];

  const strength = ({ kind, distance }) =>
    PEAK[kind] * (1 - 0.6 * (distance / (kind === 'threat' ? BLEED_TUNING.threatRange : BLEED_TUNING.boxRange)));

  function place(ghost, cue) {
    ghost.key = cue.key;
    ghost.kind = cue.kind;
    ghost.level = 0;
    ghost.material.color.copy(ERA_COLOR[1 - getTimeline()]);
    if (cue.kind === 'threat') {
      ghost.mesh.scale.set(0.62, 1.78, 0.5);
      ghost.mesh.position.set(cue.pos.x, cue.pos.y + 0.89, cue.pos.z);
      return;
    }
    const { box } = cue;
    const span = (min, max, at) => [Math.max(min, at - REACH), Math.min(max, at + REACH)];
    const [x0, x1] = span(box.minX, box.maxX, player.pos.x);
    const [y0, y1] = span(box.minY, box.maxY, player.pos.y + 0.6);
    const [z0, z1] = span(box.minZ, box.maxZ, player.pos.z);
    ghost.mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    ghost.mesh.scale.set(Math.max(0.05, x1 - x0) + 0.02, Math.max(0.05, y1 - y0) + 0.02, Math.max(0.05, z1 - z0) + 0.02);
  }

  function probe() {
    const { then, now } = getLevel().collision;
    const timeline = getTimeline();
    cues = diff.probe(then, now, timeline, player.pos);
    const threat = nearestThreat(getEnemies()?.enemies, timeline, player.pos);
    if (threat) {
      cues.length = Math.min(cues.length, BLEED_TUNING.maxCues - 1);
      cues.unshift(threat);
    }
    for (const ghost of ghosts) {
      const cue = cues.find((c) => c.key === ghost.key);
      ghost.target = cue ? strength(cue) : 0;
    }
    for (const cue of cues) {
      if (ghosts.some((g) => g.key === cue.key)) continue;
      const free = ghosts.find((g) => !g.key);
      if (!free) continue; // one is still fading out
      place(free, cue);
      free.target = strength(cue);
    }
    const say = voice.pick(cues);
    if (say) {
      const at = say.pos ?? { x: (say.box.minX + say.box.maxX) / 2, y: player.pos.y + 1, z: (say.box.minZ + say.box.maxZ) / 2 };
      audio.playBleed?.(at, { threat: say.kind === 'threat', level: say.kind === 'cover' ? 0.6 : 1 });
    }
  }

  function clear() {
    cues = [];
    for (const ghost of ghosts) {
      ghost.key = null;
      ghost.level = ghost.target = 0;
      ghost.mesh.visible = false;
    }
  }

  function reset() {
    clear();
    voice.reset();
    pushback.reset();
    post.setPushback(0);
  }

  shift.on('shift', ({ to, auto }) => {
    clear(); // the other era is the one just left
    probeTimer = 0.35;
    if (auto) return; // nobody hurried
    const level = pushback.shift(to);
    if (level > 0) audio.playPushback?.(level);
  });

  function tick(dt) {
    pushback.tick(dt);
    post.setPushback(pushback.level);
    // With both eras open the ghost draws all this, and a dead device shows nothing.
    if (!isLive() || player.dead || shift.isLocked() || eraLink.modes?.isDual || eraLink.modes?.mode === 'dead') {
      if (cues.length || ghosts.some((g) => g.mesh.visible)) clear();
      return;
    }
    clock += dt;
    voice.tick(dt);
    probeTimer -= dt;
    if (probeTimer <= 0) {
      probeTimer = BLEED_TUNING.probeSeconds;
      probe();
    }
    for (const g of ghosts) {
      if (!g.key) continue;
      g.level += (g.target - g.level) * (1 - Math.exp(-dt * 5));
      if (g.target === 0 && g.level < 0.01) {
        g.key = null;
        g.level = 0;
      }
      const shimmer = settings.state.reducedFlash ? 0.8 : 0.72 + 0.2 * Math.sin(clock * 5.3 + g.phase) + 0.08 * Math.sin(clock * 23 + g.phase * 3);
      g.material.opacity = g.level * shimmer;
      g.mesh.visible = g.level > 0.012;
    }
  }

  return {
    tick,
    reset,
    setWarmupVisible(visible, camera) {
      for (const [i, g] of ghosts.entries()) {
        g.mesh.visible = visible;
        g.material.opacity = visible ? 0.2 : 0;
        if (visible) {
          g.mesh.scale.setScalar(0.4);
          g.mesh.position.set(0, 0, -3).applyQuaternion(camera.quaternion).add(camera.position).add(new THREE.Vector3(0, i * 0.3, 0));
        }
      }
    },
    getState: () => ({
      cues: cues.map(({ kind, key, distance }) => ({ kind, key, distance: Number(distance.toFixed(2)) })),
      shown: ghosts.filter((g) => g.mesh.visible).length,
      pushback: Number(pushback.level.toFixed(4)),
      heat: Number(pushback.heat.toFixed(3)),
    }),
  };
}
