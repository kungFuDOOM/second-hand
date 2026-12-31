/**
 * Effects layer for the cutscene director: screen flash with bloom and vignette pulse, temporal surge,
 * held lamps, sparks, incoming fire, steam and burning wreckage. It drives pools that already exist
 * (fx.js, lighting.js, post.js), so nothing compiles while a scene is running. Everything it touches is put
 * back by end(), which also runs on skip.
 */
import * as THREE from 'three';
import { createFireSystem } from '../fx/fireSmoke.js';
import { createSteamSystem } from '../fx/steam.js';

const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _n = new THREE.Vector3();

export function createSceneFx({ scenes, scene, post, lighting, fx, getTimeline = () => 1, getTier = () => 'High' }) {
  const wash = new THREE.Color();
  const scratch = new THREE.Color();
  let pulses = [];
  let lamps = [];
  let steam = null; // { from, to, t0, dur } ramp
  let steamLevel = 0;
  let current = null;
  let lit = false;

  // Built once at boot (hidden) so the shaders are part of the normal warmup.
  const kits = new Map();
  for (const def of Object.values(scenes)) {
    if (!def.fires && !def.steam) continue;
    const kit = { fires: [], steam: null };
    for (const spec of def.fires ?? []) {
      const system = createFireSystem({ emitters: spec.emitters });
      system.update(-1);
      scene.add(system.object);
      kit.fires.push({ t: spec.t ?? 0, system });
    }
    if (def.steam) {
      kit.steam = createSteamSystem({ jets: def.steam });
      kit.steam.setStrength(0);
      scene.add(kit.steam.object);
    }
    kits.set(def.id, kit);
  }

  function addKit(def) {
    if (!def?.fires && !def?.steam) return;
    const kit = { fires: [], steam: null };
    for (const spec of def.fires ?? []) {
      const system = createFireSystem({ emitters: spec.emitters });
      system.update(-1);
      scene.add(system.object);
      kit.fires.push({ t: spec.t ?? 0, system });
    }
    if (def.steam) {
      kit.steam = createSteamSystem({ jets: def.steam });
      kit.steam.setStrength(0);
      scene.add(kit.steam.object);
    }
    kits.set(def.id, kit);
  }

  function registerScenes(extra = {}) {
    for (const def of Object.values(extra)) addKit(def);
  }

  function unregisterScenes(ids = []) {
    for (const id of ids) {
      const kit = kits.get(id);
      if (!kit) continue;
      for (const f of kit.fires) {
        scene.remove(f.system.object);
        f.system.dispose();
      }
      if (kit.steam) {
        scene.remove(kit.steam.object);
        kit.steam.dispose();
      }
      kits.delete(id);
    }
  }

  function begin(id) {
    end();
    current = kits.get(id) ?? null;
    const high = getTier() !== 'Low';
    current?.fires.forEach((f) => f.system.setDetail(high));
    current?.steam?.setDetail(high);
  }

  /** Runs one timeline event. Returns false when the name is not an effect. */
  function run(ev, t) {
    switch (ev.name) {
      case 'flash':
        pulses.push({ t, dur: ev.dur ?? 0.5, color: new THREE.Color(ev.color ?? '#ffffff'), strength: ev.strength ?? 0.6, bloom: ev.bloom ?? 0, vignette: ev.vignette ?? 0 });
        return true;
      case 'surge':
        post?.triggerShiftEffects?.(getTimeline());
        return true;
      case 'lamp':
        lamps.push({ t, dur: ev.dur ?? 1, at: ev.at, to: ev.to ?? null, laps: ev.laps ?? 1, ease: ev.ease, color: ev.color ?? '#ff8c2c', intensity: ev.intensity ?? 60, distance: ev.distance ?? 16, slot: ev.slot ?? 0, shape: ev.shape ?? 'hold' });
        return true;
      case 'sparks':
        fx?.spawnBurst?.({ point: _to.fromArray(ev.at), normal: _n.fromArray(ev.normal ?? [0, 1, 0]).normalize(), count: ev.count ?? 10, scale: ev.scale ?? 1, dust: ev.dust ?? 0, timeline: getTimeline() });
        return true;
      case 'shot':
        _from.fromArray(ev.from);
        _to.fromArray(ev.to);
        _n.fromArray(ev.normal ?? [0, 1, 0]).normalize();
        fx?.spawnEnemyShot?.({ start: _from, hitPoint: _to, hitNormal: _n, didHit: true, timeline: getTimeline() });
        if (ev.muzzle !== false) {
          const aim = _n.copy(_to).sub(_from).normalize();
          fx?.spawnBurst?.({ point: _from, normal: aim, count: 3, scale: 1.3, timeline: getTimeline() });
        }
        return true;
      case 'steam':
        steam = { from: steamLevel, to: ev.strength ?? 1, t0: t, dur: ev.dur ?? 0.4 };
        return true;
      default:
        return false;
    }
  }

  function lampLevel(lamp, u) {
    if (lamp.shape === 'burst') return (1 - u) * (1 - u);
    if (lamp.shape === 'alarm') return 0.55 + 0.45 * Math.sin(u * lamp.dur * 7.5);
    return Math.min(1, u * lamp.dur * 8);
  }

  /** Called after the lighting tick, with the scene clock. */
  function update(t) {
    let bloom = 0;
    let vignette = 0;
    wash.setRGB(0, 0, 0);
    pulses = pulses.filter((p) => t < p.t + p.dur);
    for (const p of pulses) {
      const u = Math.max(0, (t - p.t) / p.dur);
      const k = (1 - u) * (1 - u);
      wash.add(scratch.copy(p.color).multiplyScalar(p.strength * k));
      bloom += p.bloom * k;
      vignette = Math.max(vignette, p.vignette * (1 - u));
    }
    post?.setScenePulse?.(wash, { bloom, vignette });

    const before = lamps.length;
    lamps = lamps.filter((l) => t < l.t + l.dur);
    if (before > lamps.length) lighting?.restorePointLights?.();
    for (const lamp of lamps) {
      const dst = lighting?.pointLights?.[lamp.slot];
      if (!dst) continue;
      lit = true;
      dst.position.fromArray(lamp.at);
      if (lamp.to) {
        const u = Math.max(0, (t - lamp.t) / lamp.dur) * lamp.laps;
        const k = lamp.laps > 1 ? u % 1 : u;
        dst.position.lerp(_to.fromArray(lamp.to), lamp.ease === 'in' ? k * k : k);
      }
      dst.color.set(lamp.color);
      dst.intensity = lamp.intensity * lampLevel(lamp, Math.max(0, (t - lamp.t) / lamp.dur));
      dst.distance = lamp.distance;
      dst.decay = 2;
    }

    if (current) {
      for (const f of current.fires) f.system.update(t >= f.t ? t - f.t : -1);
      if (steam) {
        const u = Math.min(1, Math.max(0, (t - steam.t0) / steam.dur));
        steamLevel = steam.from + (steam.to - steam.from) * u;
      }
      current.steam?.update(t);
      current.steam?.setStrength(steamLevel);
    }
  }

  function end() {
    pulses = [];
    lamps = [];
    steam = null;
    steamLevel = 0;
    post?.setScenePulse?.(null);
    if (lit) lighting?.restorePointLights?.();
    lit = false;
    if (current) {
      current.fires.forEach((f) => f.system.update(-1));
      current.steam?.setStrength(0);
    }
    current = null;
  }

  return {
    begin,
    run,
    update,
    end,
    registerScenes,
    unregisterScenes,
    /** Boot warmup: shows every system for one frame so its programs compile then. */
    setWarmupVisible(visible) {
      for (const kit of kits.values()) {
        kit.fires.forEach((f) => f.system.update(visible ? 0.2 : -1));
        kit.steam?.setStrength(visible ? 1 : 0);
      }
    },
    dispose() {
      end();
      for (const kit of kits.values()) {
        for (const f of kit.fires) {
          scene.remove(f.system.object);
          f.system.dispose();
        }
        if (kit.steam) {
          scene.remove(kit.steam.object);
          kit.steam.dispose();
        }
      }
      kits.clear();
    },
  };
}
