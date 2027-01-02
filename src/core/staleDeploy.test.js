import test from 'node:test';
import assert from 'node:assert/strict';

import { CHECK_WINDOW_MS, RELOAD_KEY, RETRY_WINDOW_MS, createStaleDeployRecovery, freshUrl, isChunkLoadError, mainScriptOf } from './staleDeploy.js';

const index = (name) => `<head><script type="module" crossorigin src="/second-hand/assets/${name}.js"></script></head>`;

function setup({ href = 'https://game.test/second-hand/?mission=transit', storage = new Map(), blocked = false, deployed = 'index-new', fetchFails = false, at = 1e12, canReload } = {}) {
  const handlers = {};
  const replaced = [];
  let failed = 0;
  const clock = { at };
  const win = {
    location: { href, replace: (url) => replaced.push(url) },
    get sessionStorage() {
      if (blocked) throw new Error('blocked');
      return { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
    },
    addEventListener: (type, fn) => { handlers[type] = fn; },
    document: { querySelector: () => ({ outerHTML: index('index-old') }) },
    fetch: async () => {
      if (fetchFails) throw new TypeError('Load failed');
      return { ok: true, text: async () => index(deployed) };
    },
  };
  const recovery = createStaleDeployRecovery({ win, now: () => clock.at, canReload, onFailed: () => { failed += 1; } });
  return { recovery, handlers, replaced, storage, clock, get failed() { return failed; } };
}

test('chunk load errors are told apart from other errors', () => {
  for (const text of ['Importing a module script failed.', 'Failed to fetch dynamically imported module: https://x/a.js', 'error loading dynamically imported module']) {
    assert.equal(isChunkLoadError(new TypeError(text)), true, text);
  }
  assert.equal(isChunkLoadError(new TypeError('x is not a function')), false);
  assert.equal(isChunkLoadError(undefined), false);
});

test('the fresh URL keeps the other parameters and replaces an old stamp', () => {
  assert.equal(freshUrl('https://g.test/a/?mission=transit&_v=1#x', 2), 'https://g.test/a/?mission=transit&_v=2#x');
});

test('one failure reported several times reloads once and shows no message', () => {
  const s = setup();
  s.handlers['vite:preloadError']();
  s.handlers['vite:preloadError']();
  s.handlers.unhandledrejection({ reason: new TypeError('Importing a module script failed.') });
  assert.deepEqual(s.replaced, ['https://game.test/second-hand/?mission=transit&_v=1000000000000']);
  assert.equal(s.storage.get(RELOAD_KEY), '1000000000000');
  assert.equal(s.failed, 0);
});

test('a failure right after the reload shows the message, a later one may reload again', () => {
  const s = setup({ storage: new Map([[RELOAD_KEY, String(1e12 - 5000)]]) });
  s.handlers['vite:preloadError']();
  assert.equal(s.replaced.length, 0);
  assert.equal(s.failed, 1);
  s.clock.at += RETRY_WINDOW_MS;
  s.handlers['vite:preloadError']();
  assert.equal(s.replaced.length, 1);
});

test('the stamp in the URL stops a loop when storage is blocked', () => {
  assert.equal(setup({ blocked: true }).failed, 0);
  const first = setup({ blocked: true });
  first.handlers['vite:preloadError']();
  const second = setup({ blocked: true, href: first.replaced[0], at: 1e12 + 9000 });
  second.handlers['vite:preloadError']();
  assert.equal(second.replaced.length, 0);
  assert.equal(second.failed, 1);
});

test('other rejections and failures during play are left alone', () => {
  const s = setup({ canReload: () => false });
  s.handlers['vite:preloadError']();
  assert.equal(s.replaced.length + s.failed, 0);
  const other = setup();
  other.handlers.unhandledrejection({ reason: new Error('NotAllowedError') });
  assert.equal(other.replaced.length + other.failed, 0);
});

test('the title check reloads only a stale, idle page', async () => {
  const stale = setup();
  await stale.recovery.check(() => true);
  assert.equal(stale.replaced.length, 1);

  for (const options of [{ deployed: 'index-old' }, { fetchFails: true }, { deployed: 'not-a-build' }, { storage: new Map([[RELOAD_KEY, String(1e12 - CHECK_WINDOW_MS + 1)]]) }]) {
    const s = setup(options);
    await s.recovery.check(() => true);
    assert.equal(s.replaced.length + s.failed, 0, JSON.stringify(options));
  }

  const started = setup();
  let asked = 0;
  await started.recovery.check(() => asked++ === 0); // PLAY pressed while the answer was on its way
  assert.equal(started.replaced.length, 0);
});

test('the main script is read from a built index only', () => {
  assert.equal(mainScriptOf(index('index-CkNkZXui')), 'index-CkNkZXui.js');
  assert.equal(mainScriptOf('<script type="module" src="/src/main.js"></script>'), null);
});
