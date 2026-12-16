/**
 * End of mission card. Shown when Holt goes down the crew passage hatch at the end of The Sealing:
 * the mission title, a few run stats, the next shift teased, and one button to play again.
 * Owns its own DOM and style; works with mouse, touch, keyboard (Enter, Space) and a pad (A, Start).
 */

const STYLE = `
#end-card { position: fixed; inset: 0; z-index: 24; display: flex; align-items: center; justify-content: center;
  background: radial-gradient(ellipse at 50% 40%, rgba(16, 22, 28, 0.86), rgba(2, 3, 5, 0.97));
  opacity: 0; pointer-events: none; transition: opacity 1.6s ease;
  font-family: "Barlow Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif;
  padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px); }
#end-card.show { opacity: 1; pointer-events: auto; }
#end-card .ec-box { display: flex; flex-direction: column; align-items: center; gap: 1.6dvh; text-align: center;
  max-width: min(92vw, 760px); }
#end-card .ec-kicker { font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; font-size: 12px;
  letter-spacing: 0.32em; color: #46d8d2; text-transform: uppercase; }
#end-card .ec-title { font-size: clamp(40px, 9vw, 104px); line-height: 0.92; font-weight: 700; letter-spacing: 0.12em;
  color: #eef6fa; text-shadow: 0 0 24px rgba(40, 120, 200, 0.55), 0 2px 4px #000; }
#end-card .ec-sub { font-size: clamp(15px, 2.4vw, 24px); letter-spacing: 0.42em; font-weight: 700; color: #f4b942;
  border-top: 1px solid rgba(238, 246, 250, 0.35); padding-top: 8px; text-transform: uppercase; }
#end-card .ec-stats { display: grid; grid-template-columns: repeat(4, minmax(64px, 1fr)); gap: 2.2vw; margin-top: 1.2dvh; }
#end-card .ec-stat b { display: block; font-size: clamp(22px, 4vw, 40px); color: #f2f5f7; font-weight: 700; }
#end-card .ec-stat span { display: block; font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  font-size: 10px; letter-spacing: 0.2em; color: #8f9aa5; text-transform: uppercase; }
#end-card .ec-next { margin-top: 1.4dvh; font-size: clamp(14px, 2vw, 19px); color: #c7cfd6; letter-spacing: 0.06em; line-height: 1.35; }
#end-card .ec-next em { font-style: normal; color: #46d8d2; letter-spacing: 0.2em; font-weight: 700; display: block;
  font-size: 0.8em; margin-bottom: 2px; }
#end-card button { margin-top: 1.6dvh; min-width: 44px; min-height: 44px; padding: 10px 28px; cursor: pointer;
  border: 1px solid rgba(244, 185, 66, 0.7); background: rgba(15, 18, 22, 0.85); color: #f4b942;
  font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; font-size: 13px; letter-spacing: 0.22em;
  text-transform: uppercase; touch-action: manipulation; }
#end-card button:focus-visible { outline: 2px solid #46d8d2; outline-offset: 3px; }
@media (max-height: 420px) {
  #end-card .ec-box { gap: 1dvh; }
  #end-card .ec-stats { margin-top: 0.4dvh; }
}
`;

function formatTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

export function createEndCard({ onReplay = null } = {}) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'end-card';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <div class="ec-box">
      <div class="ec-kicker">Merrow Arc / 2411 : 2650</div>
      <div class="ec-title">THE SEALING</div>
      <div class="ec-sub">Shift complete</div>
      <div class="ec-stats">
        <div class="ec-stat"><b data-k="time">0:00</b><span>Time</span></div>
        <div class="ec-stat"><b data-k="kills">0</b><span>ASF down</span></div>
        <div class="ec-stat"><b data-k="shifts">0</b><span>Shifts</span></div>
        <div class="ec-stat"><b data-k="deaths">0</b><span>Deaths</span></div>
      </div>
      <div class="ec-next"><em>NEXT SHIFT</em>The Scrubber Halls. Wren is waiting, and someone shifted with you.</div>
      <button type="button" data-k="replay">Play again</button>
    </div>`;
  document.body.appendChild(root);
  const fields = {};
  for (const el of root.querySelectorAll('[data-k]')) fields[el.dataset.k] = el;

  let visible = false;
  let padPrev = true;
  let padRaf = 0;

  function replay() {
    if (!visible) return;
    if (typeof onReplay === 'function') onReplay();
  }
  fields.replay.addEventListener('click', replay);
  function onKey(event) {
    if (!visible) return;
    if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space') {
      event.preventDefault();
      replay();
    }
  }
  window.addEventListener('keydown', onKey);

  function pollPad() {
    padRaf = 0;
    if (!visible) return;
    let down = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      if (pad.buttons[0]?.pressed || pad.buttons[9]?.pressed) down = true;
    }
    // A press already held when the card came up must be released first.
    if (down && !padPrev) replay();
    padPrev = down;
    padRaf = requestAnimationFrame(pollPad);
  }

  function show(stats = {}) {
    fields.time.textContent = formatTime(stats.seconds || 0);
    fields.kills.textContent = String(stats.kills || 0);
    fields.shifts.textContent = String(stats.shifts || 0);
    fields.deaths.textContent = String(stats.deaths || 0);
    visible = true;
    padPrev = true;
    root.classList.add('show');
    root.setAttribute('aria-hidden', 'false');
    if (!padRaf) padRaf = requestAnimationFrame(pollPad);
    // Focus after the fade starts so a held key does not fire it.
    setTimeout(() => {
      if (visible) fields.replay.focus({ preventScroll: true });
    }, 900);
  }

  function hide() {
    visible = false;
    root.classList.remove('show');
    root.setAttribute('aria-hidden', 'true');
    if (padRaf) cancelAnimationFrame(padRaf);
    padRaf = 0;
  }

  function dispose() {
    hide();
    window.removeEventListener('keydown', onKey);
    root.remove();
    style.remove();
  }

  return {
    show,
    hide,
    dispose,
    get visible() {
      return visible;
    },
  };
}
