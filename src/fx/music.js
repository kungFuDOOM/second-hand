/**
 * Music and voice mixer, fed by the audio engine's context and master bus (so mute covers it).
 *
 * trackGain -> duckGain -> shotDuck -> musicBus -> master
 * lineGain -> voiceBus -> master
 *
 * Nothing sounds until the context is running (after the first input); the wanted music state is
 * remembered until then. Missing files are warned about once and otherwise ignored.
 */

const MUSIC_LEVEL = 0.35; // times the musicVolume setting, well under dialogue
const DUCK_GAIN = 0.4; // about -8 dB while a voice line plays
const DUCK_ATTACK = 0.15;
const DUCK_RELEASE = 0.6;
// Gunfire sidechain: every shot dips the music for a moment so the report always sits on top.
const SHOT_DUCK_ATTACK_TC = 0.006;
const SHOT_DUCK_HOLD = 0.05;
const SHOT_DUCK_RELEASE_TC = 0.2;
const CROSSFADE = 1.5;
const RAMP_STEPS = 8;
// The intro score follows scene time, which runs slow below 20 fps (main.js clamps dt).
const SYNC_INTERVAL = 0.2;
const SYNC_DRIFT = 0.3; // seconds off before the score is restarted in place
const SYNC_GAIN = 0.8;
const SYNC_MIN_RATE = 0.25;
const SYNC_MAX_RATE = 1.25;
const RESYNC_GAP = 0.5;
const STALL_SPEED = 0.05; // scene seconds per real second below which the scene counts as frozen
const RESYNC_FADE = 0.08;
const VOICE_REF_DISTANCE = 6; // metres from a positional line at which it starts to drop
const RETRY_GAP = 2;
const HELD_LINE_LIMIT = 1.5; // a line held for a stopped context is skipped once this stale
const EXPLORE_FALLBACK_MS = 20000;

// "Gazing at the Outer Rim": menu music and level 1 music. The file is pre-trimmed to the loop end
// (136.852 s, before the fade near 2:51) with a 1.2 s equal-power crossfade baked into its tail, so a
// plain loop jumps cleanly back to the loop start.
const RIM_FILE = 'assets/audio/music/outer-rim.m4a';
const RIM_LOOP_START = 28.852;
const RIM = Object.freeze({
  // gain is relative to the music bus; cutoff is the lowpass in Hz
  menu: { gain: 0.6, cutoff: 18000 }, // modest menu level
  rimQuiet: { gain: 0.42, cutoff: 1200 }, // about 7.5 dB down and dull
  rimFight: { gain: 1.0, cutoff: 18000 }, // full and bright
  rimClimax: { gain: 1.2, cutoff: 20000 }, // crescendo
});
const RIM_RAMP = 2.0; // smooth 2 s moves between intensities
const RIM_FADE_IN = 2.5;
const RIM_STATES = new Set(Object.keys(RIM));

const TRACKS = Object.freeze({
  cutscene: { file: 'assets/audio/music/intro.mp3', loop: false },
  explore: { file: 'assets/audio/music/explore.mp3', loop: true },
  combat: { file: 'assets/audio/music/combat.mp3', loop: true },
});

/** Equal-power ramp from the current value, without setValueCurveAtTime. */
function ramp(param, to, now, seconds) {
  const from = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(from, now);
  for (let i = 1; i <= RAMP_STEPS; i++) {
    const a = ((i / RAMP_STEPS) * Math.PI) / 2;
    const value = to > from ? from + (to - from) * Math.sin(a) : to + (from - to) * Math.cos(a);
    param.linearRampToValueAtTime(value, now + (seconds * i) / RAMP_STEPS);
  }
}

/** Lines in the script without a recording yet: their radio text shows, nothing is fetched. */
const VOICE_FILES = typeof __VOICE_FILES__ === 'undefined' ? null : new Set(__VOICE_FILES__);
const hasVoice = (id) => !VOICE_FILES || VOICE_FILES.has(`${id}.mp3`);

export function createMusicMixer({ assetUrl, settings = null }) {
  let ctx = null;
  let musicBus = null;
  let duckGain = null;
  let shotDuck = null;
  let voiceBus = null;
  let disposed = false;

  const buffers = new Map(); // url -> Promise<AudioBuffer | null>

  let desired = 'off';
  let current = null; // { name, src, gain, pos, rate, at, startedAt }
  let scene = null; // { time, mark, markAt, speed } while a cutscene runs
  let cinePaused = false;
  let retriedAt = -Infinity;
  let scoreReady = null;
  let exploreTimer = 0;

  // Outer Rim player: rimSource (looping) -> rimGain -> rimFilter -> duckGain
  let rimWanted = null; // intensity name, or null when stopped
  let rimSource = null;
  let rimGain = null;
  let rimFilter = null;
  let rimLoading = false;
  let rimPos = 0; // resume position after a stop
  let rimStartedAt = 0;

  const voices = new Set(); // { id, buffer, volume, at, offset, startedAt, src, gain, panner }
  let voiceEpoch = 0;
  let lastVoiceId = null;
  let held = []; // lines waiting for the context to run
  const started = new Set();
  const requested = new Set();
  const loaded = new Set();

  const running = () => Boolean(ctx && !disposed && ctx.state === 'running');
  const voiceUrl = (id) => assetUrl(`assets/audio/voice/${id}.mp3`);

  function volume(key, fallback) {
    const v = Number(settings?.state?.[key] ?? fallback);
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
  }

  function applyVolumes() {
    if (!ctx || disposed) return;
    musicBus.gain.setTargetAtTime(MUSIC_LEVEL * volume('musicVolume', 0.6), ctx.currentTime, 0.02);
    voiceBus.gain.setTargetAtTime(volume('voiceVolume', 1), ctx.currentTime, 0.02);
  }

  function load(url) {
    if (!ctx || disposed) return Promise.resolve(null);
    if (!buffers.has(url)) {
      buffers.set(
        url,
        fetch(url)
          .then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.arrayBuffer();
          })
          .then((bytes) => ctx.decodeAudioData(bytes))
          .catch((error) => {
            buffers.delete(url); // so a later request retries
            if (!disposed) console.warn(`Audio unavailable: ${url} (${error?.message || error})`);
            return null;
          })
      );
    }
    return buffers.get(url);
  }

  function loadTrack(name) {
    return load(assetUrl(TRACKS[name].file));
  }

  // --- Music ---------------------------------------------------------------

  function stopCurrent(seconds) {
    if (!current) return;
    const { src, gain } = current;
    current = null;
    const now = ctx.currentTime;
    ramp(gain.gain, 0, now, seconds);
    src.onended = () => gain.disconnect();
    src.stop(now + seconds + 0.02);
  }

  function startTrack(name, buffer, fade) {
    const now = ctx.currentTime;
    // The intro score stays on the scene clock, even if it loaded or unpaused late.
    const offset = name === 'cutscene' ? (scene?.time ?? 0) : 0;
    const rate = name === 'cutscene' ? clampRate(scene?.speed ?? 1) : 1;
    if (offset >= buffer.duration) return;
    stopCurrent(fade);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = TRACKS[name].loop;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    if (name === 'cutscene' && offset < 0.1) {
      gain.gain.value = 1;
    } else {
      gain.gain.value = 0;
      ramp(gain.gain, 1, now, name === 'cutscene' ? 0.1 : fade);
    }
    src.connect(gain);
    gain.connect(duckGain);
    src.onended = () => {
      gain.disconnect();
      if (current?.src === src) current = null;
    };
    src.start(0, offset);
    current = { name, src, gain, pos: offset, rate, at: now, startedAt: now };
    if (name === 'cutscene') setRate(current, 0); // held until scene time is seen advancing
  }

  const clampRate = (rate) => Math.min(SYNC_MAX_RATE, Math.max(SYNC_MIN_RATE, rate));
  /** Source offset of the playing track, in seconds. */
  const position = (track) => track.pos + (ctx.currentTime - track.at) * track.rate;

  function setRate(track, rate) {
    if (rate === track.rate) return;
    track.pos = position(track);
    track.at = ctx.currentTime;
    track.rate = rate;
    track.src.playbackRate.setValueAtTime(rate, track.at);
  }

  function followScene() {
    if (!scene || cinePaused || !running()) return;
    const now = ctx.currentTime;
    const elapsed = now - scene.markAt;
    if (elapsed < SYNC_INTERVAL) return;
    const rawSpeed = Math.max(0, (scene.time - scene.mark) / elapsed);
    const speed = Math.min(SYNC_MAX_RATE, rawSpeed);
    scene.speed += (speed - scene.speed) * 0.5;
    scene.mark = scene.time;
    scene.markAt = now;
    if (desired !== 'cutscene') return;
    // Scene time frozen (shader warmup at the intro start): hold the score where it is instead of
    // letting it run ahead and restarting it, so the intro score plays once.
    if (current?.name === 'cutscene') {
      if (rawSpeed < STALL_SPEED) {
        setRate(current, 0);
        scene.speed = 0;
        return;
      }
      if (current.rate === 0) {
        setRate(current, 1);
        current.startedAt = now;
      }
    }
    if (current?.name !== 'cutscene') {
      if (now - retriedAt >= RETRY_GAP) {
        retriedAt = now;
        apply();
      }
      return;
    }
    const drift = scene.time - position(current);
    if (Math.abs(drift) > SYNC_DRIFT) {
      if (now - current.startedAt >= RESYNC_GAP) startTrack('cutscene', current.src.buffer, RESYNC_FADE);
      return;
    }
    const steady = Math.abs(scene.speed - 1) < 0.08 && Math.abs(drift) < 0.1;
    setRate(current, steady ? 1 : clampRate(scene.speed + drift * SYNC_GAIN));
  }

  /** Scene seconds from the director each live tick; null when the scene ends. */
  function setSceneClock(seconds) {
    if (seconds === null) {
      scene = null;
      return;
    }
    scene ??= { time: seconds, mark: seconds, markAt: ctx?.currentTime ?? 0, speed: 1 };
    scene.time = seconds;
    flushHeld();
    followScene();
  }

  function apply(fade = CROSSFADE) {
    if (!running()) return;
    const name = desired;
    if (name === 'off') {
      stopCurrent(fade);
      return;
    }
    if (current?.name === name) return;
    loadTrack(name).then((buffer) => {
      if (desired !== name || current?.name === name || !running()) return;
      if (name === 'cutscene' && cinePaused) return;
      if (buffer) startTrack(name, buffer, fade);
      else stopCurrent(fade);
    });
  }

  function applyRimIntensity(name, seconds = RIM_RAMP) {
    if (!rimGain || !rimFilter) return;
    const now = ctx.currentTime;
    const { gain, cutoff } = RIM[name];
    ramp(rimGain.gain, gain, now, seconds);
    // Cutoff sweep, linear in pitch, over the same time.
    const f = rimFilter.frequency;
    const from = Math.max(20, f.value);
    f.cancelScheduledValues(now);
    f.setValueAtTime(from, now);
    f.exponentialRampToValueAtTime(cutoff, now + seconds);
  }

  function startRim(buffer, name) {
    const now = ctx.currentTime;
    rimFilter = ctx.createBiquadFilter();
    rimFilter.type = 'lowpass';
    rimFilter.Q.value = 0.707;
    rimFilter.frequency.value = RIM[name].cutoff;
    rimGain = ctx.createGain();
    rimGain.gain.value = 0;
    rimSource = ctx.createBufferSource();
    rimSource.buffer = buffer;
    rimSource.loop = true;
    rimSource.loopStart = RIM_LOOP_START;
    rimSource.loopEnd = buffer.duration;
    rimSource.connect(rimGain);
    rimGain.connect(rimFilter);
    rimFilter.connect(duckGain);
    const offset = rimPos > 0 && rimPos < buffer.duration ? rimPos : 0;
    rimSource.start(0, offset);
    rimStartedAt = now - offset;
    ramp(rimGain.gain, RIM[name].gain, now, RIM_FADE_IN);
  }

  function stopRim(seconds) {
    if (!rimSource) return;
    const now = ctx.currentTime;
    const src = rimSource;
    const g = rimGain;
    const f = rimFilter;
    rimPos = Math.max(0, (now - rimStartedAt) % src.buffer.duration);
    rimSource = null;
    ramp(g.gain, 0, now, seconds);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
      f.disconnect();
    };
    src.stop(now + seconds + 0.05);
  }

  function setRim(name, fade = 1.5) {
    rimWanted = name;
    if (!running()) return;
    if (!name) {
      stopRim(fade);
      return;
    }
    if (rimSource) {
      applyRimIntensity(name);
      return;
    }
    if (rimLoading) return;
    rimLoading = true;
    load(assetUrl(RIM_FILE)).then((buffer) => {
      rimLoading = false;
      if (!buffer || disposed || !rimWanted || rimSource || !running()) return;
      startRim(buffer, rimWanted);
    });
  }

  function setMusicState(state, { fade = CROSSFADE } = {}) {
    if (state !== 'off' && !TRACKS[state] && !RIM_STATES.has(state)) return;
    // Gameplay music beds (explore, combat) are removed: both are low drones (explore puts 70%
    // of its energy under 80 Hz) that sat under the whole level and muffled gunfire. Only the
    // cutscene score plays music now.
    if (state === 'explore' || state === 'combat') state = 'off';
    if (RIM_STATES.has(state)) {
      setRim(state);
      return;
    }
    setRim(null, state === 'cutscene' ? 1.5 : fade);
    // 'cutscene' always restarts from the top.
    if (state === desired && state !== 'cutscene') return;
    desired = state;
    if (state === 'cutscene') {
      cinePaused = false;
      retriedAt = -Infinity;
      if (running()) stopCurrent(0.05);
    }
    apply(fade);
  }

  // --- Voice ---------------------------------------------------------------

  function duck(on) {
    if (!ctx) return;
    const now = ctx.currentTime;
    duckGain.gain.cancelScheduledValues(now);
    duckGain.gain.setValueAtTime(duckGain.gain.value, now);
    duckGain.gain.linearRampToValueAtTime(on ? DUCK_GAIN : 1, now + (on ? DUCK_ATTACK : DUCK_RELEASE));
  }

  /** Gunfire sidechain: dips the music to `depth` (linear) at once, then lets it back up. */
  function duckForShot(depth = 0.6) {
    if (!shotDuck || !running()) return;
    const now = ctx.currentTime;
    const g = shotDuck.gain;
    const target = Math.min(depth, g.value);
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(target, now, SHOT_DUCK_ATTACK_TC);
    g.setTargetAtTime(1, now + SHOT_DUCK_HOLD, SHOT_DUCK_RELEASE_TC);
  }

  /** A line out of a loudspeaker in the room: full level beside it, still readable from across the hall. */
  function placeVoice(at) {
    const panner = ctx.createPanner();
    panner.panningModel = settings?.quality === 'Low' ? 'equalpower' : 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = VOICE_REF_DISTANCE;
    panner.maxDistance = 80;
    panner.rolloffFactor = 0.7;
    if (panner.positionX) {
      panner.positionX.value = at.x;
      panner.positionY.value = at.y;
      panner.positionZ.value = at.z;
    } else panner.setPosition(at.x, at.y, at.z);
    return panner;
  }

  function startVoice(voice) {
    const src = ctx.createBufferSource();
    src.buffer = voice.buffer;
    const gain = ctx.createGain();
    gain.gain.value = voice.volume;
    src.connect(gain);
    const panner = voice.at ? placeVoice(voice.at) : null;
    if (panner) gain.connect(panner).connect(voiceBus);
    else gain.connect(voiceBus);
    voice.panner = panner;
    src.onended = () => {
      gain.disconnect();
      panner?.disconnect();
      voices.delete(voice);
      if (voices.size === 0) duck(false);
    };
    voice.src = src;
    voice.gain = gain;
    voice.startedAt = ctx.currentTime;
    src.start(0, voice.offset);
    started.add(voice.id);
    duck(true);
  }

  function silenceVoice(voice) {
    if (!voice.src) return;
    voice.src.onended = null;
    voice.src.stop();
    voice.gain?.disconnect();
    voice.panner?.disconnect();
    voice.src = null;
  }

  function stopVoice() {
    voiceEpoch += 1;
    held = [];
    if (voices.size === 0) return;
    for (const voice of voices) silenceVoice(voice);
    voices.clear();
    duck(false);
  }

  function addVoice(voice) {
    voices.add(voice);
    if (!cinePaused) startVoice(voice);
  }

  /** Too late to play: the scene (or, outside one, the wall clock) has moved on. */
  function stale(line) {
    const late =
      line.sceneTime !== null && scene ? scene.time - line.sceneTime : (performance.now() - line.wallTime) / 1000;
    return late > HELD_LINE_LIMIT;
  }

  function flushHeld() {
    if (!held.length || !running()) return;
    const lines = held;
    held = [];
    for (const line of lines) if (!stale(line)) addVoice(line.voice);
  }

  /** One line at a time, unless `overlap` layers it over the current one. `at` {x, y, z}: it comes from there. */
  function playVoice(id, { volume: level = 1, overlap = false, at = null } = {}) {
    if (!overlap) stopVoice();
    const epoch = voiceEpoch;
    const request = { sceneTime: scene?.time ?? null, wallTime: performance.now() };
    const waited = !running();
    requested.add(id);
    lastVoiceId = id;
    if (!hasVoice(id)) return Promise.resolve(false);
    return load(voiceUrl(id)).then((buffer) => {
      if (buffer) loaded.add(id);
      if (!buffer || disposed || epoch !== voiceEpoch) return false;
      const voice = { id, buffer, volume: level, at: at && { x: at.x, y: at.y, z: at.z }, offset: 0, startedAt: 0, src: null };
      const line = { voice, ...request };
      if (!running()) held.push(line);
      else if (waited && stale(line)) return false;
      else addVoice(voice);
      return true;
    });
  }

  function preloadVoices(ids) {
    for (const id of ids) {
      if (!hasVoice(id)) continue;
      load(voiceUrl(id)).then((buffer) => buffer && loaded.add(id));
    }
  }

  // --- Cutscene pause ------------------------------------------------------

  /** Holds the intro score and any line while the scene clock is stopped (pause, hidden tab). */
  function setCutscenePaused(paused) {
    if (!ctx || disposed || paused === cinePaused) return;
    const now = ctx.currentTime;
    cinePaused = paused;
    if (paused) {
      if (desired === 'cutscene') stopCurrent(0.05);
      for (const voice of voices) {
        if (voice.src) voice.offset += now - voice.startedAt;
        silenceVoice(voice);
      }
      if (voices.size) duck(false);
      return;
    }
    if (scene) Object.assign(scene, { mark: scene.time, markAt: now });
    for (const voice of voices) {
      if (voice.offset < voice.buffer.duration) startVoice(voice);
      else voices.delete(voice);
    }
    if (desired === 'cutscene') apply();
  }

  // --- Wiring --------------------------------------------------------------

  function attach(context, master) {
    ctx = context;
    musicBus = ctx.createGain();
    duckGain = ctx.createGain();
    voiceBus = ctx.createGain();
    musicBus.gain.value = MUSIC_LEVEL * volume('musicVolume', 0.6);
    voiceBus.gain.value = volume('voiceVolume', 1);
    shotDuck = ctx.createGain();
    duckGain.connect(shotDuck);
    shotDuck.connect(musicBus);
    musicBus.connect(master);
    voiceBus.connect(master);
    ctx.addEventListener('statechange', () => {
      if (rimWanted && !rimSource) setRim(rimWanted);
      apply();
      flushHeld();
    });
  }

  // Called on every gesture and SFX, so a track that keeps failing to load is not refetched each time.
  function unlock() {
    if (rimWanted && !rimSource) setRim(rimWanted);
    flushHeld();
    if (!running() || ctx.currentTime - retriedAt < RETRY_GAP) return;
    if (desired !== 'off' && current?.name !== desired) retriedAt = ctx.currentTime;
    apply();
  }

  function preloadScore() {
    scoreReady = loadTrack('cutscene');
    return scoreReady;
  }

  const INPUT_EVENTS = ['pointerdown', 'keydown', 'touchend'];
  function preloadExplore() {
    if (!ctx) return;
    for (const type of INPUT_EVENTS) window.removeEventListener(type, preloadExplore, true);
    const go = () => {
      clearTimeout(exploreTimer);
      loadTrack('explore');
    };
    // Not in competition with the intro score for bandwidth.
    if (!scoreReady) return go();
    exploreTimer = setTimeout(go, EXPLORE_FALLBACK_MS);
    scoreReady.then(go);
  }
  for (const type of INPUT_EVENTS) window.addEventListener(type, preloadExplore, true);

  const onVisibility = () => {
    if (document.hidden && desired === 'cutscene') setCutscenePaused(true);
  };
  document.addEventListener('visibilitychange', onVisibility);

  const unsubscribe = settings?.onChange?.((_state, key) => {
    if (key === 'musicVolume' || key === 'voiceVolume') applyVolumes();
  });

  return {
    attach,
    unlock,
    setMusicState,
    setSceneClock,
    preloadScore,
    playVoice,
    stopVoice,
    preloadVoices,
    setCutscenePaused,
    duckForShot,
    isVoicePlaying: () => voices.size > 0,
    getDebug: () => ({
      musicState: rimWanted ?? desired,
      rimPlaying: Boolean(rimSource) && running(),
      rimGain: rimGain ? Number(rimGain.gain.value.toFixed(3)) : null,
      rimCutoff: rimFilter ? Math.round(rimFilter.frequency.value) : null,
      rimPos: rimSource ? Number(((ctx.currentTime - rimStartedAt) % rimSource.buffer.duration).toFixed(2)) : null,
      musicTrack: current?.name ?? null,
      musicPlaying: (Boolean(current) || Boolean(rimSource)) && running(),
      voicePlaying: voices.size > 0,
      shotDuck: shotDuck ? Number(shotDuck.gain.value.toFixed(3)) : null,
      voiceRequested: Array.from(requested),
      voiceLoaded: Array.from(loaded),
      lastVoiceId,
      voiceStarted: Array.from(started),
      sceneTime: scene?.time ?? null,
      scorePos: current?.name === 'cutscene' ? position(current) : null,
      scoreRate: current?.name === 'cutscene' ? current.rate : null,
    }),
    dispose() {
      stopVoice();
      if (ctx) stopCurrent(0);
      if (ctx) stopRim(0);
      disposed = true;
      clearTimeout(exploreTimer);
      unsubscribe?.();
      for (const type of INPUT_EVENTS) window.removeEventListener(type, preloadExplore, true);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
