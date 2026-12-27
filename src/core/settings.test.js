import test from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY_MODES, createSettings, normalizeQualityMode, resolveQualityTier } from './settings.js';
import { touchLookGain } from './input.js';

function visit(store = new Map(), search = '') {
  globalThis.window = {
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    location: { search },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    devicePixelRatio: 2,
  };
  return { settings: createSettings(search), store };
}

test('Low, Medium and High are kept, and Medium has its own render settings', () => {
  const { settings, store } = visit();
  const ratio = {};
  for (const mode of ['Low', 'Medium', 'High']) {
    settings.setQualityMode(mode);
    assert.equal(visit(store).settings.state.qualityMode, QUALITY_MODES[mode.toUpperCase()]);
    ratio[mode] = settings.getMaxPixelRatio();
    if (mode === 'Medium') {
      const rung = settings.getDynamicRung();
      assert.equal(rung.gtao, false);
      assert.equal(rung.bloom, true);
      assert.equal(settings.state.quality, 'High', 'no second set of shaders');
    }
  }
  assert.ok(ratio.Low <= ratio.Medium && ratio.Medium <= ratio.High && ratio.Low < ratio.High);
});

test('unknown modes fall back to Auto, and a weak device keeps the Low assets in Medium', () => {
  assert.equal(normalizeQualityMode('ultra'), QUALITY_MODES.AUTO);
  assert.equal(normalizeQualityMode('MEDIUM'), QUALITY_MODES.MEDIUM);
  assert.equal(resolveQualityTier(QUALITY_MODES.MEDIUM, true), 'Low');
  assert.equal(resolveQualityTier(QUALITY_MODES.HIGH, true), 'High');
});

test('sensitivities and volumes are kept, clamped and told to listeners', () => {
  const { settings, store } = visit();
  const heard = [];
  settings.onChange((state, change) => heard.push(change));
  settings.setSensitivity(1.4);
  settings.setTouchSensitivity(2.2);
  settings.setMasterVolume(0.5);
  settings.setSfxVolume(0.2);
  settings.setSfxVolume(7);
  settings.setVoiceVolume(0.3);
  assert.equal(heard.length, 6);
  const { state } = visit(store).settings;
  assert.deepEqual([state.sensitivity, state.touchSensitivity, state.masterVolume, state.sfxVolume, state.voiceVolume], [1.4, 2.2, 0.5, 1, 0.3]);
});

test('an older save without a touch setting starts from its one sensitivity', () => {
  const first = visit();
  first.settings.setSensitivity(1.8);
  const [[key, raw]] = [...first.store];
  const old = JSON.parse(raw);
  delete old.touchSensitivity;
  assert.equal(visit(new Map([[key, JSON.stringify(old)]])).settings.state.touchSensitivity, 1.8);
});

test('touch look follows the touch slider alone', () => {
  const gain = (sensitivity, touchSensitivity) => touchLookGain({ sensitivity, touchSensitivity }) * sensitivity;
  assert.ok(Math.abs(gain(2, 1) - gain(0.5, 1)) < 1e-9);
  assert.ok(Math.abs(gain(1, 2) - 2 * gain(1, 1)) < 1e-9);
});

test('someone who asked the system for less motion starts with little screen shake, and can turn it up', () => {
  const { store } = visit();
  globalThis.window.matchMedia = (q) => ({ matches: q.includes('prefers-reduced-motion'), addEventListener() {} });
  const settings = createSettings('');
  assert.equal(settings.state.screenShake, 0.25);
  settings.setScreenShake(0.8);
  assert.equal(visit(store).settings.state.screenShake, 0.8);
  assert.equal(visit().settings.state.screenShake, 1);
});
