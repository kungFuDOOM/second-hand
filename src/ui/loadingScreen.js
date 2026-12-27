/**
 * Boot and mission-start loading card. Progress is 0..1; stage text names the current step
 * so a long compile never looks frozen.
 */
export function createLoadingScreen({ root, fill, status, percent } = {}) {
  const screen = root ?? document.getElementById('loading-screen');
  const bar = fill ?? document.getElementById('loading-bar-fill');
  const label = status ?? document.getElementById('loading-status');
  const pct = percent ?? document.getElementById('loading-percent');
  let value = 0;

  function setProgress(next, text) {
    value = Math.max(0, Math.min(1, Number(next) || 0));
    if (bar) bar.style.width = `${Math.round(value * 100)}%`;
    if (pct) pct.textContent = `${Math.round(value * 100)}%`;
    if (text && label) label.textContent = text;
    screen?.setAttribute('aria-valuenow', String(Math.round(value * 100)));
  }

  return {
    show(text = 'Loading...') {
      screen?.classList.remove('hidden');
      screen?.removeAttribute('hidden');
      setProgress(Math.max(value, 0.02), text);
    },
    hide() {
      setProgress(1, 'Ready');
      screen?.classList.add('hidden');
    },
    setProgress,
    get progress() {
      return value;
    },
  };
}
