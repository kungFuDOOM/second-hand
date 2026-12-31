import * as THREE from 'three';
import { CUTSCENES } from './scenes.js';
import { createPoser } from './actorPoses.js';

/**
 * In-engine cutscene director (real-time game graphics, no video).
 *
 * A scene is plain data (see scenes.js): consecutive shots with camera position / look / fov
 * curves, actor cues (pooled stand-in soldiers from enemies.js), subtitle, sfx and event cues.
 * While a scene plays the director owns the camera (applied after the camera rig each frame),
 * hides the HUD and viewmodel, locks input, and main.js freezes enemies, AI and mission timers.
 * Every scene plays once per run, can be skipped, and hands control back with either a short
 * camera blend or a dip to black.
 */

const BLEND_SECONDS = 0.6;
const SKIP_LOCKOUT_SECONDS = 0.25;
const KEY_SUPPRESS_MS = 450;
const SKIP_KEYS = new Set(['Enter', 'Escape', 'Space', 'NumpadEnter']);
const PAD_SKIP_BUTTONS = [0, 1, 9]; // A, B, Start
const WALK_REF_SPEED = 1.6;
const RUN_REF_SPEED = 4.0;

const STYLE = `
#cine { position: fixed; inset: 0; pointer-events: none; z-index: 22; visibility: hidden;
  --cine-bar: max(7dvh, calc((100dvh - 100vw / 2.39) / 2));
  font-family: "Barlow Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif; }
@supports not (height: 1dvh) {
  #cine { --cine-bar: max(7vh, calc((100vh - 100vw / 2.39) / 2)); } }
#cine.on, #cine.leaving { visibility: visible; }
#cine .cine-bar { position: absolute; left: 0; right: 0; height: var(--cine-bar); background: #000;
  transform: scaleY(0); transition: transform 450ms cubic-bezier(0.2, 0.7, 0.2, 1); }
#cine .cine-top { top: 0; transform-origin: top; }
#cine .cine-bottom { bottom: 0; transform-origin: bottom; }
#cine.on .cine-bar { transform: scaleY(1); }
#cine-sub { position: absolute; left: 50%; transform: translateX(-50%);
  bottom: calc(var(--cine-bar) + 2dvh + env(safe-area-inset-bottom, 0px));
  max-width: min(86vw, 900px); box-sizing: border-box; padding: 0.35em 0.8em 0.4em;
  text-align: center; color: #f2f5f7; font-size: clamp(15px, 2.6vw, 24px); line-height: 1.25;
  letter-spacing: 0.02em; background: rgba(6, 9, 12, 0.72); border-radius: 4px;
  text-shadow: 0 1px 3px #000, 0 0 2px #000; opacity: 0; transition: opacity 160ms ease; }
#cine-sub.show { opacity: 1; }
#cine-title { position: absolute; left: 7vw; bottom: calc(var(--cine-bar) + 16dvh); color: #eef6fa;
  opacity: 0; transition: opacity 700ms ease; text-shadow: 0 0 18px rgba(40, 120, 200, 0.8), 0 2px 4px #000; }
#cine-title.show { opacity: 1; }
#cine-title b { display: block; font-size: clamp(48px, 10vw, 128px); line-height: 0.95; letter-spacing: 0.1em; }
#cine-title span { display: block; font-size: clamp(15px, 2.4vw, 28px); font-weight: 700; letter-spacing: 0.5em;
  color: #46d8d2; border-top: 1px solid rgba(238, 246, 250, 0.5); padding-top: 6px; }
#cine-title.sting { left: 0; right: 0; text-align: center; bottom: calc(var(--cine-bar) + 20dvh); transition: opacity 220ms ease;
  text-shadow: 0 0 26px rgba(255, 130, 40, 0.55), 0 2px 6px #000; }
#cine-title.sting b { font-size: clamp(34px, 7.2vw, 96px); letter-spacing: 0.08em; }
#cine-title.sting.show b { animation: cine-sting 520ms cubic-bezier(0.1, 0.8, 0.2, 1) both; }
#cine-title.sting span { display: inline-block; margin-top: 10px; padding: 8px 0 0 0.5em; color: #f4b942; border-top-color: rgba(244, 185, 66, 0.6); }
#cine-title.name { transition: opacity 260ms ease; text-shadow: 0 0 18px rgba(0, 0, 0, 0.9), 0 2px 4px #000; }
#cine-title.name b { font-size: clamp(30px, 5vw, 72px); letter-spacing: 0.06em; }
#cine-title.name span { font-size: clamp(12px, 1.5vw, 20px); letter-spacing: 0.26em; color: #f4b942; border-top-color: rgba(244, 185, 66, 0.7); }
@keyframes cine-sting { from { letter-spacing: 0.34em; opacity: 0; } to { letter-spacing: 0.08em; opacity: 1; } }
@media (prefers-reduced-motion: reduce) { #cine-title.sting.show b { animation: none; } }
#cine-sub .cine-spk { display: block; font-size: 0.72em; letter-spacing: 0.16em; font-weight: 700;
  color: #46d8d2; text-transform: uppercase; }
#cine-sub.asf .cine-spk { color: #f4b942; }
#cine-skip { position: absolute; pointer-events: auto; cursor: pointer;
  top: calc(var(--cine-bar) + 8px + env(safe-area-inset-top, 0px));
  right: max(12px, env(safe-area-inset-right, 0px)); min-width: 44px; min-height: 44px;
  padding: 0 16px; border-radius: 6px; border: 1px solid rgba(238, 242, 245, 0.55);
  background: rgba(8, 11, 14, 0.66); color: #eef2f5; font: inherit; font-size: 15px; font-weight: 700;
  letter-spacing: 0.14em; opacity: 0; transition: opacity 300ms ease; touch-action: manipulation; }
#cine.on #cine-skip { opacity: 1; }
#cine-skip:focus-visible { outline: 2px solid #46d8d2; outline-offset: 2px; }
@media (max-height: 420px) {
  #cine { --cine-bar: max(7dvh, calc((100dvh - 100vw / 2.39) / 2)); }
  #cine-sub { font-size: clamp(14px, 2.2vw, 16px); bottom: calc(var(--cine-bar) + 1.5dvh + env(safe-area-inset-bottom, 0px)); }
  #cine-skip { font-size: 13px; padding: 0 12px; }
}
`;

const smooth = (u) => u * u * (3 - 2 * u);
const EASE = {
  linear: (u) => u,
  inOut: smooth,
  out: (u) => 1 - (1 - u) * (1 - u),
  in: (u) => u * u,
};

function wrapAngle(a) {
  const twoPi = Math.PI * 2;
  return a - Math.round(a / twoPi) * twoPi;
}

/** Position/look curve over normalized time: 1 point = constant, 2 = lerp, 3+ = centripetal Catmull-Rom. */
function makeCurve(points) {
  if (points.length === 1) return () => points[0];
  if (points.length === 2) {
    const out = new THREE.Vector3();
    return (u) => out.lerpVectors(points[0], points[1], u);
  }
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const out = new THREE.Vector3();
  return (u) => curve.getPoint(u, out);
}

function makeScalarCurve(values, fallback) {
  if (!Array.isArray(values) || values.length === 0) return () => fallback;
  if (values.length === 1) return () => values[0];
  return (u) => {
    const f = u * (values.length - 1);
    const i = Math.min(values.length - 2, Math.floor(f));
    return values[i] + (values[i + 1] - values[i]) * (f - i);
  };
}

export function createCinematicDirector({
  camera,
  cameraRig = null,
  player,
  vmScene = null,
  hud = null,
  input = null,
  audio = null,
  settings = null,
  getEnemies = () => null,
  isPlaying = () => true,
  enabled = true,
  stage = null,
  sceneFx = null,
}) {
  let isEnabled = Boolean(enabled);
  const played = new Set();
  const scenes = { ...CUTSCENES };
  const registerScenes = (extra = {}) => {
    Object.assign(scenes, extra);
    sceneFx?.registerScenes?.(extra);
  };
  const unregisterScenes = (ids = []) => {
    for (const id of ids) delete scenes[id];
    sceneFx?.unregisterScenes?.(ids);
  };

  // Active scene runtime.
  let scene = null;
  let sceneId = null;
  let t = 0;
  let shots = [];
  let duration = 0;
  let shotIndex = 0;
  let onEnd = null;
  let onHook = null;
  let cues = [];
  let cueCursor = 0;
  let subs = [];
  let titles = [];
  let shakeAmp = 0;
  let subText = { speaker: '', text: '' };
  const actors = new Map();
  let sceneSeed = 0;
  let lastDevice = '';
  let padPrev = false;
  let suppressKeysUntil = 0;
  let fadeValue = 0;
  let viewmodelHidden = false;

  // Handoff blend (camera returns to the live player camera).
  let blending = false;
  let blendT = 0;
  const blendPos = new THREE.Vector3();
  const blendQuat = new THREE.Quaternion();
  let blendFov = 50;

  // Last camera pose written by the director.
  const camPos = new THREE.Vector3();
  const camQuat = new THREE.Quaternion();
  let camFov = 50;

  const _eye = new THREE.Vector3();
  const _look = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _zAxis = new THREE.Vector3(0, 0, 1);
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _tgtPos = new THREE.Vector3();
  const _tgtQuat = new THREE.Quaternion();
  const _origin = new THREE.Vector3();

  // ---------------------------------------------------------------------------
  // DOM
  // ---------------------------------------------------------------------------
  const styleEl = document.createElement('style');
  styleEl.id = 'cine-style';
  styleEl.textContent = STYLE;
  document.head.appendChild(styleEl);

  const root = document.createElement('div');
  root.id = 'cine';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <div class="cine-bar cine-top"></div>
    <div class="cine-bar cine-bottom"></div>
    <div id="cine-sub" aria-live="polite"><span class="cine-spk"></span><span class="cine-txt"></span></div>
    <div id="cine-title"><b></b><span></span></div>
    <button id="cine-skip" type="button">SKIP</button>`;
  document.body.appendChild(root);
  const elBarTop = root.querySelector('.cine-top');
  const elSub = root.querySelector('#cine-sub');
  const elSpk = root.querySelector('.cine-spk');
  const elTxt = root.querySelector('.cine-txt');
  const elSkip = root.querySelector('#cine-skip');
  const elTitle = root.querySelector('#cine-title');
  function setTitle(card) {
    if (card) {
      elTitle.firstElementChild.textContent = card.title;
      elTitle.lastElementChild.textContent = card.place;
      elTitle.classList.toggle('sting', card.style === 'sting');
      elTitle.classList.toggle('name', card.style === 'name');
    }
    elTitle.classList.toggle('show', Boolean(card));
  }
  let leaveTimer = 0;

  elSkip.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    audio?.unlock?.();
  });
  elSkip.addEventListener('click', (event) => {
    event.stopPropagation();
    audio?.unlock?.();
    requestSkip();
  });

  function onKeyDown(event) {
    if (!SKIP_KEYS.has(event.code)) return;
    if (!scene) {
      // Swallow the auto-repeat of the key that skipped, so a held Space is not a jump.
      if (event.repeat && performance.now() < suppressKeysUntil) event.stopImmediatePropagation();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) requestSkip();
  }
  window.addEventListener('keydown', onKeyDown, true);

  function setSkipLabel() {
    const device = input ? input.activeDevice : 'kbm';
    if (device === lastDevice) return;
    lastDevice = device;
    elSkip.textContent = device === 'touch' ? 'SKIP' : device === 'gamepad' ? 'SKIP [A]' : 'SKIP [ENTER]';
  }

  function setSubtitle(speaker, text) {
    if (speaker === subText.speaker && text === subText.text) return;
    subText = { speaker, text };
    if (text) {
      elSpk.textContent = speaker || '';
      elSpk.hidden = !speaker;
      elTxt.textContent = text;
      elSub.classList.toggle('asf', /^ASF\b/.test(speaker || ''));
    }
    elSub.classList.toggle('show', Boolean(text));
  }

  // ---------------------------------------------------------------------------
  // Scene setup
  // ---------------------------------------------------------------------------
  function resolvePoint(pt, out = new THREE.Vector3()) {
    if (Array.isArray(pt)) return out.set(pt[0], pt[1], pt[2]);
    out.set(pt.p[0], pt.p[1], pt.p[2]);
    if (pt.rel === 'player') {
      out.x += _origin.x;
      out.y += _origin.y;
      out.z += _origin.z;
    }
    return out;
  }

  function compileScene(def) {
    _origin.set(player.pos.x, player.pos.y, player.pos.z);
    let start = 0;
    shots = def.shots.map((shot) => {
      const cam = shot.cam || {};
      const compiled = {
        start,
        dur: shot.dur,
        ease: EASE[cam.ease] || EASE.inOut,
        sway: cam.sway ?? 0.012,
        pos: makeCurve((cam.pos || [[0, 1.6, 0]]).map((p) => resolvePoint(p))),
        look: makeCurve((cam.look || [[0, 1.6, 1]]).map((p) => resolvePoint(p))),
        fov: makeScalarCurve(cam.fov, 50),
        // A single value rolls from level to that angle; a list is a curve over the shot.
        roll: Array.isArray(cam.roll) ? makeScalarCurve(cam.roll, 0) : cam.roll ? (e) => cam.roll * e : null,
      };
      start += shot.dur;
      return compiled;
    });
    duration = start;

    cues = [];
    for (const a of def.actors || []) cues.push({ t: a.t ?? 0, type: 'spawn', ...a });
    for (const c of def.cues || []) cues.push({ ...c });
    for (const s of def.sfx || []) cues.push({ t: s.t, type: 'sfx', ...s });
    for (const e of def.events || []) cues.push({ t: e.t, type: 'event', ...e });
    for (const s of def.subtitles || []) if (s.voice) cues.push({ t: s.t, type: 'voice', voice: s.voice });
    for (const v of def.voices || []) cues.push({ type: 'voice', ...v });
    audio?.preloadVoices?.(cues.filter((c) => c.type === 'voice').map((c) => c.voice));
    cues.sort((a, b) => a.t - b.t);
    cueCursor = 0;
    subs = (def.subtitles || []).slice().sort((a, b) => a.t - b.t);
    titles = def.titles || [];
    shakeAmp = 0;
  }

  function updateCameraPose(time, outPos, outQuat) {
    let idx = shots.length - 1;
    for (let i = 0; i < shots.length; i++) {
      if (time + 1e-6 < shots[i].start + shots[i].dur) { // the same tolerance as the cues, so both cut on one frame
        idx = i;
        break;
      }
    }
    shotIndex = idx;
    const shot = shots[idx];
    const u = Math.min(1, Math.max(0, (time - shot.start) / shot.dur));
    const e = shot.ease(u);
    _eye.copy(shot.pos(e));
    _look.copy(shot.look(e));
    const shakeScale = settings?.state ? Math.min(1, Math.max(0, Number(settings.state.screenShake ?? 1))) : 1;
    if (shot.sway > 0 && shakeScale > 0) {
      const s = shot.sway * shakeScale;
      _eye.x += Math.sin(time * 1.7 + sceneSeed) * s;
      _eye.y += Math.sin(time * 2.3 + sceneSeed * 2) * s * 0.7;
      _eye.z += Math.sin(time * 1.3 + sceneSeed * 3) * s;
    }
    if (shakeAmp > 0.001 && shakeScale > 0) {
      const a = shakeAmp * shakeAmp * 0.3 * shakeScale;
      _eye.x += Math.sin(time * 53) * a;
      _eye.y += Math.sin(time * 41 + 1.3) * a;
      _look.x += Math.sin(time * 37 + 0.7) * a * 0.8;
      _look.y += Math.sin(time * 47 + 2.1) * a * 0.8;
    }
    _m.lookAt(_eye, _look, _up);
    outQuat.setFromRotationMatrix(_m);
    const shakeRoll = shakeAmp > 0.001 ? Math.sin(time * 33 + 0.4) * shakeAmp * shakeAmp * 0.035 * shakeScale : 0;
    if (shot.roll || shakeRoll) {
      _q.setFromAxisAngle(_zAxis, (shot.roll ? shot.roll(e) : 0) + shakeRoll);
      outQuat.multiply(_q);
    }
    outPos.copy(_eye);
    return shot.fov(e);
  }

  // ---------------------------------------------------------------------------
  // Actors
  // ---------------------------------------------------------------------------
  function enemiesApi() {
    return getEnemies();
  }

  function spawnActor(cue) {
    const enemies = enemiesApi();
    if (!enemies?.acquireActor) return;
    const existing = actors.get(cue.id);
    if (existing) releaseActorEntry(cue.id);
    const actor = enemies.acquireActor(cue.variant || 'asf');
    if (!actor) return;
    const p = resolvePoint(cue.at);
    const yaw = cue.yaw ?? 0;
    actor.setPose(p.x, p.y, p.z, yaw);
    actor.play(cue.clip || 'Idle_Gun', { fade: 0, offset: ((sceneSeed + actors.size * 0.37) % 1) * 0.8 });
    actors.set(cue.id, {
      actor,
      pos: p,
      yaw,
      yawTarget: yaw,
      path: null,
      poser: null,
    });
    if (cue.pose) poseActor(actors.get(cue.id), cue.pose, 0);
    actor.root.updateMatrixWorld(true);
  }

  /** Holds the actor in a pose from actorPoses.js, blending over `seconds` from the one before. */
  function poseActor(entry, name, seconds) {
    if (!entry.poser) {
      entry.actor.play('Idle_Gun', { fade: 0, timeScale: 0 });
      entry.actor.update(0);
      entry.poser = createPoser(entry.actor.root);
    }
    if (entry.poser?.set(name, seconds)) entry.poser.update(0);
  }

  function dropPose(entry) {
    entry.poser?.release();
    entry.poser = null;
  }

  function releaseActorEntry(id) {
    const entry = actors.get(id);
    if (!entry) return;
    dropPose(entry);
    entry.actor.root.rotation.x = 0;
    enemiesApi()?.releaseActor?.(entry.actor);
    actors.delete(id);
  }

  function startMove(entry, cue) {
    const pts = [entry.pos.clone()];
    for (const p of cue.path) pts.push(resolvePoint(p));
    const speed = cue.speed || RUN_REF_SPEED;
    entry.path = { pts, seg: 0, speed, pending: cue.after || null };
    if (cue.clip) {
      const ref = cue.clip === 'Walk' ? WALK_REF_SPEED : RUN_REF_SPEED;
      entry.actor.play(cue.clip, { fade: cue.fade ?? 0.2, timeScale: Math.min(1.4, Math.max(0.6, speed / ref)) });
    }
  }

  function faceYaw(entry, cue) {
    if (typeof cue.yaw === 'number') return cue.yaw;
    const target = cue.lookAt === 'camera' ? camPos : cue.lookAt ? resolvePoint(cue.lookAt) : null;
    if (!target) return entry.yawTarget;
    return Math.atan2(target.x - entry.pos.x, target.z - entry.pos.z);
  }

  function tickActors(dt) {
    for (const entry of actors.values()) {
      const path = entry.path;
      if (path) {
        let step = path.speed * dt;
        while (step > 0 && path.seg < path.pts.length - 1) {
          const b = path.pts[path.seg + 1];
          const dx = b.x - entry.pos.x;
          const dz = b.z - entry.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 1e-4) entry.yawTarget = Math.atan2(dx, dz);
          if (dist <= step) {
            entry.pos.set(b.x, b.y, b.z);
            step -= dist;
            path.seg += 1;
          } else {
            const k = step / dist;
            entry.pos.x += dx * k;
            entry.pos.z += dz * k;
            step = 0;
          }
        }
        if (path.seg >= path.pts.length - 1) {
          entry.path = null;
          if (path.pending) entry.actor.play(path.pending, { fade: 0.2 });
        }
      }
      // Smooth turn toward the target yaw.
      const diff = wrapAngle(entry.yawTarget - entry.yaw);
      entry.yaw += diff * Math.min(1, dt * (entry.path ? 14 : 7));
      let lift = 0;
      if (entry.dive) {
        // Head first through a hatch: up off the back foot, over, and down.
        entry.dive.age += dt;
        const u = Math.min(1, entry.dive.age / entry.dive.dur);
        lift = Math.sin(Math.min(1, u * 1.15) * Math.PI) * entry.dive.height;
        entry.actor.root.rotation.order = 'YXZ';
        entry.actor.root.rotation.x = smooth(u) * 1.35;
      }
      entry.actor.setPose(entry.pos.x, entry.pos.y + lift, entry.pos.z, entry.yaw);
      entry.actor.update(dt);
      entry.poser?.update(dt);
    }
  }

  function runCue(cue) {
    switch (cue.type) {
      case 'spawn':
        spawnActor(cue);
        break;
      case 'despawn':
        releaseActorEntry(cue.id);
        break;
      case 'play': {
        const entry = actors.get(cue.id);
        if (entry) dropPose(entry);
        entry?.actor.play(cue.clip, { fade: cue.fade ?? 0.2, timeScale: cue.timeScale ?? 1 });
        break;
      }
      case 'face': {
        const entry = actors.get(cue.id);
        if (entry) entry.yawTarget = faceYaw(entry, cue);
        break;
      }
      case 'move': {
        const entry = actors.get(cue.id);
        if (entry) {
          dropPose(entry);
          startMove(entry, cue);
        }
        break;
      }
      case 'pose': {
        const entry = actors.get(cue.id);
        if (entry) poseActor(entry, cue.pose, cue.dur ?? 0.6);
        break;
      }
      case 'dive': {
        const entry = actors.get(cue.id);
        if (entry) entry.dive = { age: 0, dur: cue.dur ?? 0.7, height: cue.height ?? 0.6 };
        break;
      }
      case 'sfx':
        playSfx(cue);
        break;
      case 'event':
        runEvent(cue);
        break;
      case 'voice':
        audio?.playVoice?.(cue.voice, { volume: cue.volume, overlap: cue.overlap });
        break;
      default:
        break;
    }
  }

  function playSfx(cue) {
    if (!audio) return;
    switch (cue.name) {
      case 'enemyShot':
        audio.playEnemyShot?.(cue.at ? resolvePoint(cue.at) : camPos);
        break;
      case 'telegraph':
        audio.playEnemyTelegraph?.(cue.at ? resolvePoint(cue.at) : camPos);
        break;
      case 'tick':
        audio.playLockoutReadyTick?.();
        break;
      case 'deny':
        audio.playDeny?.();
        break;
      case 'bodyHit':
        audio.playBodyHit?.(false);
        break;
      case 'explosion':
        audio.playExplosion?.(cue.at ? resolvePoint(cue.at) : camPos, { size: cue.size ?? 1 });
        break;
      case 'chargeBeep':
        audio.playChargeBeep?.(cue.at ? resolvePoint(cue.at) : camPos, { urgent: Boolean(cue.urgent) });
        break;
      default:
        // Set piece samples (fx/stings.js). `fallback` is a second cue for one that has no file yet.
        if (!audio.playSting?.(cue.name, { at: cue.at ? resolvePoint(cue.at) : null, volume: cue.volume ?? 1, offset: cue.offset ?? 0 }) && cue.fallback) playSfx(cue.fallback);
        break;
    }
  }

  function runEvent(cue) {
    if (sceneFx?.run(cue, t)) return;
    if (cue.name === 'shake') shakeAmp = Math.max(shakeAmp, cue.trauma ?? 0.4);
    if (cue.name === 'music') audio?.setMusicState?.(cue.state, { fade: cue.fade });
    if (cue.name === 'stage' && scene?.stage) stage?.show(cue.id);
    // Hooks hand a named beat back to whoever started the scene (the mission's set pieces).
    if (cue.name === 'hook') onHook?.(cue.id);
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------
  function setLocked(locked) {
    if (locked) {
      input?.setGameplayActive(false);
    } else if (isPlaying()) {
      input?.flush?.();
      input?.setGameplayActive(true);
    }
  }

  function setViewmodelHidden(hide) {
    viewmodelHidden = hide;
    if (vmScene) vmScene.visible = !hide;
  }

  function canPlay(id) {
    return Boolean(isEnabled && scenes[id] && !scene && !played.has(id) && !player.dead);
  }

  function play(id, { onEnd: cb = null, onEvent = null, force = false } = {}) {
    const def = scenes[id];
    if (!isEnabled || !def || scene || player.dead) return false;
    if (played.has(id) && !force) return false;
    played.add(id);

    scene = def;
    sceneId = id;
    onEnd = cb;
    onHook = onEvent;
    t = 0;
    shotIndex = 0;
    sceneSeed = (id.length * 1.7) % 6.28;
    compileScene(def);
    // A leftover radio line must not talk over the scene.
    audio?.stopVoice?.();
    audio?.setSceneClock?.(0);
    if (def.music) audio?.setMusicState?.(def.music);
    setTitle(null);
    if (def.stage) stage?.begin();
    sceneFx?.begin(id);
    setLocked(true);
    setSubtitle('', '');
    setViewmodelHidden(true);
    hud?.setCinematic?.(true);
    enemiesApi()?.setCutsceneHidden?.(true);
    lastDevice = '';
    setSkipLabel();
    padPrev = true; // a pad button already held must not skip
    clearTimeout(leaveTimer);
    root.classList.remove('leaving');
    root.classList.add('on');
    root.setAttribute('aria-hidden', 'false');
    blending = false;
    fadeValue = def.fadeIn ? 1 : 0;

    // First frame pose, so the very first rendered frame already belongs to the scene.
    camFov = updateCameraPose(0, camPos, camQuat);
    runDueCues();
    return true;
  }

  function runDueCues() {
    while (cueCursor < cues.length && cues[cueCursor].t <= t + 1e-6) {
      runCue(cues[cueCursor]);
      cueCursor += 1;
    }
  }

  function clearActors() {
    for (const id of Array.from(actors.keys())) releaseActorEntry(id);
  }

  /** Ends the running scene. `silent` skips the onEnd callback (mission restarts, debug cancel). */
  function finish({ silent = false, ended = false } = {}) {
    if (!scene) return;
    const def = scene;
    if (!ended) {
      audio?.stopVoice?.();
      audio?.stopStings?.();
    }
    if (def.music === 'cutscene') audio?.setMusicState?.('explore', { fade: ended ? 1.5 : 0.8 });
    audio?.setCutscenePaused?.(false);
    audio?.setSceneClock?.(null);
    const cb = onEnd;
    scene = null;
    sceneId = null;
    onEnd = null;
    onHook = null;
    clearActors();
    if (def.stage) stage?.end();
    sceneFx?.end();
    setTitle(null);
    enemiesApi()?.setCutsceneHidden?.(false);
    setSubtitle('', '');
    hud?.setCinematic?.(false);
    setLocked(false);
    suppressKeysUntil = performance.now() + KEY_SUPPRESS_MS;
    fadeValue = 0;

    root.classList.remove('on');
    root.classList.add('leaving');
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => root.classList.remove('leaving'), 500);
    root.setAttribute('aria-hidden', 'true');

    if (!silent && def.handoff !== 'fade') {
      blending = true;
      blendT = 0;
      blendPos.copy(camPos);
      blendQuat.copy(camQuat);
      blendFov = camFov;
    } else {
      blending = false;
      setViewmodelHidden(false);
    }
    if (!silent && cb) cb();
  }

  function cancel() {
    if (!scene) return;
    finish({ silent: true });
  }

  function requestSkip() {
    if (!scene || t < SKIP_LOCKOUT_SECONDS) return false;
    finish();
    return true;
  }

  function skip() {
    if (!scene) return false;
    finish();
    return true;
  }

  function reset() {
    cancel();
    blending = false;
    setViewmodelHidden(false);
    played.clear();
  }

  // ---------------------------------------------------------------------------
  // Per frame
  // ---------------------------------------------------------------------------
  function pollGamepad() {
    const down = Boolean(input?.isPadButtonDown?.(PAD_SKIP_BUTTONS));
    if (down && !padPrev) requestSkip();
    padPrev = down;
  }

  function tick(dt) {
    if (blending) {
      blendT += dt / BLEND_SECONDS;
      if (blendT >= 0.5) setViewmodelHidden(false);
      if (blendT >= 1) blending = false;
    }
    if (!scene) return;

    if (player.dead) {
      finish();
      return;
    }
    // Keep the lock even if a pause/resume or gamepad start re-enabled gameplay input.
    if (input?.gameplayActive) input.setGameplayActive(false);
    setSkipLabel();

    // Scene time only advances while the game is live (not behind the pause overlay).
    audio?.setCutscenePaused?.(!isPlaying());
    if (!isPlaying()) return;
    pollGamepad();
    if (!scene) return;

    t += dt;
    audio?.setSceneClock?.(t);
    shakeAmp = Math.max(0, shakeAmp - dt * 0.8);
    runDueCues();
    setTitle(titles.find((c) => t >= c.t && t < c.t + c.dur) || null);
    tickActors(dt);

    // Subtitles.
    let line = null;
    for (const s of subs) {
      if (t >= s.t && t < s.t + s.dur) {
        line = s; // no break: a newer line wins over the tail of the one before it
      }
    }
    setSubtitle(line ? line.speaker || '' : '', line ? line.text : '');

    // Fade envelope (scene start and the dip to black before a fade handoff).
    let fade = 0;
    if (scene.fadeIn) fade = Math.max(fade, 1 - Math.min(1, t / scene.fadeIn));
    if (scene.handoff === 'fade' && scene.fadeOut) {
      fade = Math.max(fade, smooth(Math.min(1, Math.max(0, (t - (duration - scene.fadeOut)) / scene.fadeOut))));
    }
    fadeValue = fade;

    if (t >= duration) finish({ ended: true });
  }

  let debugCam = null;
  const _dbgM = new THREE.Matrix4();
  const _dbgUp = new THREE.Vector3(0, 1, 0);

  /** Called after cameraRig.tick: overrides the camera while a scene plays or blends out. */
  function applyCamera() {
    if (scene) {
      camFov = updateCameraPose(Math.min(t, duration), camPos, camQuat);
      if (debugCam) {
        // Test/screenshot override: fixed close-up framing while the scene still runs.
        _dbgM.lookAt(debugCam.pos, debugCam.look, _dbgUp);
        camPos.copy(debugCam.pos);
        camQuat.setFromRotationMatrix(_dbgM);
        camFov = debugCam.fov;
      }
      camera.position.copy(camPos);
      camera.quaternion.copy(camQuat);
      if (Math.abs(camera.fov - camFov) > 1e-4) {
        camera.fov = camFov;
        camera.updateProjectionMatrix();
      }
      return;
    }
    if (blending) {
      const k = smooth(Math.min(1, blendT));
      _tgtPos.copy(camera.position);
      _tgtQuat.copy(camera.quaternion);
      const targetFov = camera.fov;
      camera.position.lerpVectors(blendPos, _tgtPos, k);
      camera.quaternion.slerpQuaternions(blendQuat, _tgtQuat, k);
      camera.fov = blendFov + (targetFov - blendFov) * k;
      camera.updateProjectionMatrix();
    }
  }

  function getState() {
    const actorCount = actors.size;
    return {
      enabled: isEnabled,
      current: sceneId,
      active: Boolean(scene),
      shotIndex: scene ? shotIndex : -1,
      shotCount: scene ? shots.length : 0,
      elapsed: Number(t.toFixed(3)),
      duration: Number(duration.toFixed(3)),
      played: Array.from(played),
      blending,
      fade: Number(fadeValue.toFixed(3)),
      letterbox: {
        visible: root.classList.contains('on'),
        barHeight: elBarTop.offsetHeight,
      },
      subtitle: subText.text ? { ...subText } : null,
      actors: actorCount,
      viewmodelVisible: vmScene ? vmScene.visible : true,
      skipButtonVisible: root.classList.contains('on') && elSkip.offsetParent !== null,
    };
  }

  function list() {
    return Object.keys(scenes).map((id) => ({
      id,
      duration: scenes[id].shots.reduce((sum, s) => sum + s.dur, 0),
      shots: scenes[id].shots.length,
      handoff: scenes[id].handoff,
      played: played.has(id),
    }));
  }

  function dispose() {
    cancel();
    window.removeEventListener('keydown', onKeyDown, true);
    clearTimeout(leaveTimer);
    root.remove();
    styleEl.remove();
  }

  /** Called after the lighting tick: animates the scene's staging set and its borrowed lights. */
  function lateTick() {
    if (scene?.stage) stage?.update(scene.stageTime?.(t) ?? t, camera);
    if (scene) sceneFx?.update(t);
  }

  return {
    lateTick,
    play,
    canPlay,
    skip,
    cancel,
    reset,
    tick,
    applyCamera,
    setDebugCamera(pos, look, fov = 40) {
      debugCam = pos
        ? { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look), fov }
        : null;
    },
    getState,
    list,
    dispose,
    registerScenes,
    unregisterScenes,
    setEnabled(value) {
      isEnabled = Boolean(value);
      if (!isEnabled) cancel();
      return isEnabled;
    },
    get enabled() {
      return isEnabled;
    },
    get isActive() {
      return Boolean(scene);
    },
    get isBlending() {
      return blending;
    },
    get fade() {
      return fadeValue;
    },
    get hidesViewmodel() {
      return viewmodelHidden;
    },
  };
}
