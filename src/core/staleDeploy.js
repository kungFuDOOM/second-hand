/**
 * Recovery for a page that outlived its deploy. Every deploy replaces the hashed chunks, so a page
 * running the previous bundle gets a 404 for its mission code. It reloads once, with a cache-busting
 * query, because a plain reload can be served the same cached index.html again.
 */
export const RELOAD_KEY = 'sh-stale-reload-at'; // also read by public/assets/stale-reload.js
export const RELOAD_PARAM = '_v';
export const RETRY_WINDOW_MS = 60_000;
/** The title check fires by itself, so it waits far longer than a player pressing PLAY again. */
export const CHECK_WINDOW_MS = 600_000;
export const FAILED_TEXT = 'Update failed to load. Close this tab and open the game again.';

const CHUNK_ERROR = /importing a module script failed|dynamically imported module|unable to preload css/i;
const MAIN_SCRIPT = /<script[^>]*\ssrc="[^"]*\/(index-[\w-]+\.js)"/;

export const isChunkLoadError = (error) => CHUNK_ERROR.test(String(error?.message ?? error ?? ''));

/** The main bundle an index.html names, or null when the text is not one of our builds. */
export const mainScriptOf = (html) => MAIN_SCRIPT.exec(html)?.[1] ?? null;

export function freshUrl(href, now) {
  const url = new URL(href);
  url.searchParams.set(RELOAD_PARAM, String(now));
  return url.href;
}

/**
 * @param canReload false while the player is in a mission: nothing may reload then
 * @param onFailed  the reload already happened and did not help
 */
export function createStaleDeployRecovery({ win = window, now = Date.now, canReload = () => true, onFailed = () => {} } = {}) {
  let reloading = false;

  // The time is in the URL as well, so the loop guard holds when storage is blocked.
  function lastReloadAt() {
    let stored = 0;
    try {
      stored = Number(win.sessionStorage.getItem(RELOAD_KEY)) || 0;
    } catch {
      // Storage can be blocked.
    }
    return Math.max(stored, Number(new URL(win.location.href).searchParams.get(RELOAD_PARAM)) || 0);
  }

  function reload(windowMs) {
    const at = now();
    if (at - lastReloadAt() < windowMs) return false;
    reloading = true;
    try {
      win.sessionStorage.setItem(RELOAD_KEY, String(at));
    } catch {
      // Storage can be blocked.
    }
    win.location.replace(freshUrl(win.location.href, at));
    return true;
  }

  /** One failed import can report more than once (the Vite event, then the rejection). */
  function handleFailure() {
    if (reloading || !canReload()) return;
    if (!reload(RETRY_WINDOW_MS)) onFailed();
  }

  win.addEventListener('vite:preloadError', handleFailure);
  win.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) handleFailure();
  });

  /** Compares the deployed index.html with this page. `isIdle` is asked again once the answer is in. */
  async function check(isIdle) {
    const own = mainScriptOf(win.document.querySelector('script[type="module"][src]')?.outerHTML ?? '');
    if (!own || reloading || !isIdle()) return;
    try {
      const response = await win.fetch('./index.html', { cache: 'no-store' });
      if (!response.ok) return;
      const deployed = mainScriptOf(await response.text());
      if (deployed && deployed !== own && !reloading && isIdle()) reload(CHECK_WINDOW_MS);
    } catch {
      // Offline or blocked: the page carries on as it is.
    }
  }

  return { check, handleFailure };
}
