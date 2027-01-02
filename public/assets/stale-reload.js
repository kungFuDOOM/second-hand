// Rescue for pages still running a bundle from before src/core/staleDeploy.js existed. Those bundles
// cannot recover by themselves, but the first mission chunk they ask for is one of the two
// levelMerrow files beside this one, which land here. Same key, parameter and window as staleDeploy.js.
// All three files can be deleted once no such page can still be open.
const KEY = 'sh-stale-reload-at';
const now = Date.now();
const url = new URL(window.location.href);
let last = Number(url.searchParams.get('_v')) || 0;
try {
  last = Math.max(last, Number(sessionStorage.getItem(KEY)) || 0);
  sessionStorage.setItem(KEY, String(now));
} catch {
  // Storage can be blocked; the time in the URL still stops a loop.
}
if (now - last < 60_000) {
  const status = document.getElementById('loading-status');
  if (status) status.textContent = 'Update failed to load. Close this tab and open the game again.';
} else {
  url.searchParams.set('_v', String(now));
  window.location.replace(url.href);
}
// Never resolves, so the old bundle does not run on without its level code.
await new Promise(() => {});
