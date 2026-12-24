/**
 * Long one-shot set piece samples (cutter blast, temporal breach, bulkhead slam, turbine purge).
 * They are fetched in the background so boot never waits on them, can be positional, follow the
 * cutscene pause, and fade out when a scene is skipped. play() returns false when the sample is not
 * ready yet, so the caller can fall back to a synthesized sound.
 */

const STINGS = Object.freeze({
  cutterBlast: { file: 'sfx-cutter-blast.mp3', gain: 1.0, duckMusic: 0.35, duckAmbience: 0.3, refDistance: 26 },
  temporalBreach: { file: 'sfx-temporal-breach.mp3', gain: 0.95, duckMusic: 0.4, duckAmbience: 0.4, refDistance: 20 },
  bulkheadSlam: { file: 'sfx-bulkhead-slam.mp3', gain: 0.95, duckMusic: 0.6, duckAmbience: 0.5, refDistance: 14 },
  scrubberPurge: { file: 'sfx-scrubber-purge.mp3', gain: 0.9, duckMusic: 0.4, duckAmbience: 0.3, refDistance: 24 },
});

export const STING_IDS = Object.freeze(Object.keys(STINGS));

export function createStings({ assetUrl, getGraph, createPanner, duckForShot }) {
  const buffers = new Map();
  const loading = new Map();
  const live = new Set();
  const counts = Object.fromEntries(STING_IDS.map((id) => [id, 0]));
  let disposed = false;

  function load(id) {
    if (disposed || !STINGS[id]) return Promise.resolve(false);
    if (buffers.has(id)) return Promise.resolve(true);
    if (loading.has(id)) return loading.get(id);
    const { ctx } = getGraph();
    if (!ctx) return Promise.resolve(false);
    const job = fetch(assetUrl(`assets/audio/${STINGS[id].file}`))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((buffer) => {
        buffers.set(id, buffer);
        return true;
      })
      .catch(() => false) // a later request retries; the caller falls back to synth meanwhile
      .finally(() => loading.delete(id));
    loading.set(id, job);
    return job;
  }

  const preload = (ids = STING_IDS) => Promise.all(ids.map(load));

  function startSource(voice) {
    const { ctx } = getGraph();
    const src = ctx.createBufferSource();
    src.buffer = voice.buffer;
    src.connect(voice.gain);
    src.onended = () => {
      if (voice.src !== src) return;
      release(voice);
    };
    voice.src = src;
    voice.startedAt = ctx.currentTime;
    src.start(0, voice.offset);
  }

  function release(voice) {
    live.delete(voice);
    voice.src = null;
    voice.gain.disconnect();
    voice.panner?.disconnect();
  }

  /** Plays a sting from `offset` seconds in; `at` makes it positional. False when it is unknown or still loading. */
  function play(id, { at = null, volume = 1, offset = 0 } = {}) {
    const spec = STINGS[id];
    if (!spec || disposed) return false;
    counts[id] += 1;
    const { ctx, bus } = getGraph();
    const buffer = buffers.get(id);
    if (!ctx || !bus || !buffer || ctx.state !== 'running') {
      load(id);
      return false;
    }
    const gain = ctx.createGain();
    gain.gain.value = spec.gain * volume;
    const panner = at ? createPanner(at) : null;
    if (panner) {
      panner.refDistance = spec.refDistance;
      panner.maxDistance = 160;
      panner.rolloffFactor = 0.6;
      gain.connect(panner);
      panner.connect(bus);
    } else {
      gain.connect(bus);
    }
    const voice = { id, buffer, gain, panner, offset, startedAt: 0, src: null };
    live.add(voice);
    startSource(voice);
    duckForShot?.(spec.duckMusic, spec.duckAmbience);
    return true;
  }

  /** Fades out everything still ringing (scene skipped, mission left). */
  function stopAll(seconds = 0.35) {
    const { ctx } = getGraph();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const voice of [...live]) {
      if (!voice.src) {
        release(voice);
        continue;
      }
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
      voice.gain.gain.linearRampToValueAtTime(0, now + seconds);
      voice.src.stop(now + seconds + 0.02);
    }
  }

  let paused = false;
  function setPaused(next) {
    const { ctx } = getGraph();
    if (!ctx || next === paused) return;
    paused = next;
    for (const voice of [...live]) {
      if (paused && voice.src) {
        const src = voice.src;
        voice.src = null; // onended then ignores this source
        voice.offset += ctx.currentTime - voice.startedAt;
        src.stop();
      } else if (!paused && !voice.src) {
        if (voice.offset < voice.buffer.duration) startSource(voice);
        else release(voice);
      }
    }
  }

  return {
    preload,
    play,
    stopAll,
    setPaused,
    getState: () => ({ loaded: [...buffers.keys()], live: [...live].map((v) => v.id), counts: { ...counts } }),
    dispose() {
      disposed = true;
      stopAll(0);
      buffers.clear();
    },
  };
}
