/**
 * Music and voice mixer, fed by the audio engine's context and master bus (so mute covers it).
 *
 * trackGain -> duckGain -> musicBus -> master
 * lineGain -> voiceBus -> master
 *
 * Nothing sounds until the context is running (after the first input); the wanted music state is
 * remembered until then. Missing files are warned about once and otherwise ignored.
 */

const MUSIC_LEVEL = 0.35; // times the musicVolume setting, well under dialogue
const DUCK_GAIN = 0.4; // about -8 dB while a voice line plays
const DUCK_ATTACK = 0.15;
const DUCK_RELEASE = 0.6;
const CROSSFADE = 1.5;
const RAMP_STEPS = 8;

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

export function createMusicMixer({ assetUrl, settings = null }) {
  let ctx = null;
  let musicBus = null;
  let duckGain = null;
  let voiceBus = null;
  let disposed = false;

  const buffers = new Map(); // url -> Promise<AudioBuffer | null>

  let desired = 'off';
  let current = null; // { name, src, gain }
  let cineAnchor = 0; // context time matching scene time 0
  let cinePausedAt = null;

  const voices = new Set(); // { id, buffer, volume, offset, startedAt, src, gain }
  let voiceEpoch = 0;
  let lastVoiceId = null;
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
    const offset = name === 'cutscene' ? Math.max(0, now - cineAnchor) : 0;
    if (offset >= buffer.duration) return;
    stopCurrent(fade);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = TRACKS[name].loop;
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
    current = { name, src, gain };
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
      if (name === 'cutscene' && cinePausedAt !== null) return;
      if (buffer) startTrack(name, buffer, fade);
      else stopCurrent(fade);
    });
  }

  function setMusicState(state, { fade = CROSSFADE } = {}) {
    if (state !== 'off' && !TRACKS[state]) return;
    // 'cutscene' always restarts from the top.
    if (state === desired && state !== 'cutscene') return;
    desired = state;
    if (state === 'cutscene') {
      cineAnchor = ctx ? ctx.currentTime : 0;
      cinePausedAt = null;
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

  function startVoice(voice) {
    const src = ctx.createBufferSource();
    src.buffer = voice.buffer;
    const gain = ctx.createGain();
    gain.gain.value = voice.volume;
    src.connect(gain);
    gain.connect(voiceBus);
    src.onended = () => {
      gain.disconnect();
      voices.delete(voice);
      if (voices.size === 0) duck(false);
    };
    voice.src = src;
    voice.gain = gain;
    voice.startedAt = ctx.currentTime;
    src.start(0, voice.offset);
    duck(true);
  }

  function silenceVoice(voice) {
    if (!voice.src) return;
    voice.src.onended = null;
    voice.src.stop();
    voice.gain?.disconnect();
    voice.src = null;
  }

  function stopVoice() {
    voiceEpoch += 1;
    if (voices.size === 0) return;
    for (const voice of voices) silenceVoice(voice);
    voices.clear();
    duck(false);
  }

  /** One line at a time, unless `overlap` layers it over the current one. */
  function playVoice(id, { volume: level = 1, overlap = false } = {}) {
    if (!overlap) stopVoice();
    const epoch = voiceEpoch;
    requested.add(id);
    lastVoiceId = id;
    return load(voiceUrl(id)).then((buffer) => {
      if (buffer) loaded.add(id);
      if (!buffer || epoch !== voiceEpoch || !running()) return false;
      const voice = { id, buffer, volume: level, offset: 0, startedAt: 0, src: null };
      voices.add(voice);
      if (cinePausedAt === null) startVoice(voice);
      return true;
    });
  }

  function preloadVoices(ids) {
    for (const id of ids) {
      load(voiceUrl(id)).then((buffer) => buffer && loaded.add(id));
    }
  }

  // --- Cutscene pause ------------------------------------------------------

  /** Holds the intro score and any line while the scene clock is stopped (pause, hidden tab). */
  function setCutscenePaused(paused) {
    if (!ctx || disposed || paused === (cinePausedAt !== null)) return;
    const now = ctx.currentTime;
    if (paused) {
      cinePausedAt = now;
      if (desired === 'cutscene') stopCurrent(0.05);
      for (const voice of voices) {
        if (voice.src) voice.offset += now - voice.startedAt;
        silenceVoice(voice);
      }
      if (voices.size) duck(false);
      return;
    }
    cineAnchor += now - cinePausedAt;
    cinePausedAt = null;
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
    duckGain.connect(musicBus);
    musicBus.connect(master);
    voiceBus.connect(master);
    ctx.addEventListener('statechange', () => apply());
  }

  const INPUT_EVENTS = ['pointerdown', 'keydown', 'touchend'];
  function preloadExplore() {
    if (!ctx) return;
    for (const type of INPUT_EVENTS) window.removeEventListener(type, preloadExplore, true);
    loadTrack('explore');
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
    unlock: () => apply(),
    setMusicState,
    playVoice,
    stopVoice,
    preloadVoices,
    setCutscenePaused,
    getDebug: () => ({
      musicState: desired,
      musicTrack: current?.name ?? null,
      musicPlaying: Boolean(current) && running(),
      voicePlaying: voices.size > 0,
      voiceRequested: Array.from(requested),
      voiceLoaded: Array.from(loaded),
      lastVoiceId,
    }),
    dispose() {
      stopVoice();
      if (ctx) stopCurrent(0);
      disposed = true;
      unsubscribe?.();
      for (const type of INPUT_EVENTS) window.removeEventListener(type, preloadExplore, true);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
