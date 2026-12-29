/**
 * What Holt reads at the wheel: speed, hull and boost in a cluster low in the middle, and over the road one big call
 * for what shuts it ahead, with a bar that runs out and SHIFT when that is the way through. Owns its DOM and style.
 * Between the thumb areas of a phone: the stick is on the left, SHIFT and fire on the right.
 */

const STYLE = `
#drive-hud { position: fixed; inset: 0; z-index: 12; pointer-events: none; user-select: none; -webkit-user-select: none; display: none;
  color: #eef2f5; font-family: "Barlow Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif; }
#drive-hud.show { display: block; }
/* The panels of the man on foot (health, armor, weapon) are away at the wheel. The crosshair stays: Okafor fires at it. */
#hud.at-wheel .hud-vitals, #hud.at-wheel .hud-ammo { visibility: hidden; }
#drive-hud .dh-dash { position: absolute; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%);
  width: 300px; display: grid; grid-template-columns: auto 1fr; column-gap: 16px; align-items: end; padding: 8px 16px 10px;
  background: linear-gradient(90deg, transparent, rgba(10, 12, 16, 0.62) 16%, rgba(10, 12, 16, 0.62) 84%, transparent); }
#drive-hud .dh-speed { min-width: 92px; text-align: right; line-height: 0.82; }
#drive-hud .dh-speed b { font-size: 58px; font-weight: 700; font-variant-numeric: tabular-nums; letter-spacing: -0.01em; }
#drive-hud .dh-speed span { display: block; margin-top: 7px; font-size: 12px; font-weight: 700; letter-spacing: 0.2em; color: #aab5bf; }
#drive-hud .dh-row { display: grid; grid-template-columns: 46px 1fr; align-items: center; margin-top: 7px; font-size: 13px; font-weight: 700;
  letter-spacing: 0.12em; color: #c3ccd4; }
#drive-hud .dh-track { position: relative; height: 9px; overflow: hidden; background: rgba(238, 246, 250, 0.16); transform: skewX(-18deg); }
#drive-hud .dh-track i { position: absolute; inset: 0; transform-origin: 0 50%; background: #dfe6eb; }
#drive-hud .dh-boost i { background: #f7931a; }
#drive-hud .dh-hull.low i { background: #ff4a34; }
#drive-hud .dh-gun { grid-column: 1 / -1; margin-top: 8px; font-size: 12px; font-weight: 600; letter-spacing: 0.16em; color: #aab5bf; text-align: center; }
#drive-hud .dh-call { position: absolute; left: 50%; top: calc(24% + env(safe-area-inset-top, 0px)); transform: translateX(-50%);
  min-width: 330px; padding: 8px 26px 12px; text-align: center; opacity: 0; transition: opacity 0.12s linear;
  background: linear-gradient(90deg, transparent, rgba(10, 12, 16, 0.7) 18%, rgba(10, 12, 16, 0.7) 82%, transparent); }
#drive-hud .dh-call.on { opacity: 1; }
#drive-hud .dh-what { font-size: 21px; font-weight: 700; letter-spacing: 0.16em; color: #eef2f5; }
#drive-hud .dh-what b { margin-left: 12px; font-variant-numeric: tabular-nums; color: #ffc04d; }
#drive-hud .dh-do { font-size: 54px; line-height: 0.95; font-weight: 800; letter-spacing: 0.1em; color: #ffc04d; text-shadow: 0 2px 6px rgba(0, 0, 0, 0.8); }
#drive-hud .dh-left { position: relative; height: 6px; margin-top: 8px; overflow: hidden; background: rgba(238, 246, 250, 0.2); }
#drive-hud .dh-left i { position: absolute; inset: 0; transform-origin: 50% 50%; background: #ffc04d; }
#drive-hud .dh-call.now .dh-do, #drive-hud .dh-call.now .dh-what b { color: #ff6a50; }
#drive-hud .dh-call.now .dh-left i { background: #ff6a50; }
#drive-hud .dh-call.calm .dh-do { font-size: 38px; color: #eef2f5; }
@media (min-width: 1200px) and (min-height: 521px) {
  /* Beside the car, not over it, when there is room for that. */
  #drive-hud .dh-dash { left: calc(50% + min(19vw, 330px)); }
}
@media (max-height: 520px) {
  #drive-hud .dh-dash { width: 238px; bottom: calc(8px + env(safe-area-inset-bottom, 0px)); padding: 5px 12px 7px; column-gap: 12px; }
  #drive-hud .dh-speed { min-width: 68px; }
  #drive-hud .dh-speed b { font-size: 42px; }
  #drive-hud .dh-speed span { margin-top: 5px; }
  #drive-hud .dh-row { margin-top: 5px; }
  #drive-hud .dh-gun { display: none; }
  #drive-hud .dh-call { min-width: 250px; padding: 5px 20px 8px; }
  #drive-hud .dh-what { font-size: 17px; }
  #drive-hud .dh-do { font-size: 40px; }
  #drive-hud .dh-call.calm .dh-do { font-size: 29px; }
}
`;

/** Hazard kind to [what it is, what to do about it when a shift is not the answer]. */
export const CALLS = Object.freeze({
  gate: Object.freeze(['GATE SHUT', 'BRAKE']),
  mainGate: Object.freeze(['MAIN GATE SHUT', 'STOP HERE']),
  gap: Object.freeze(['NO DECK', 'BRAKE']),
  jump: Object.freeze(['RAMP, THEN NO DECK', 'FLAT OUT']),
  crossTram: Object.freeze(['TRAM ACROSS THE LINE', 'BRAKE']),
  works: Object.freeze(['TRACK WORKS', 'BRAKE']),
  raisedLeaf: Object.freeze(['BRIDGE IS UP', 'BRAKE']),
});
/** Seconds left when the bar is full, and when the call turns red. */
export const CALL_SECONDS = 3;
export const CALL_URGENT = 1.2;

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));

/** What the call says for a hazard, or null. Pure, so it can be tested. */
export function callFor(hazard) {
  if (!hazard) return null;
  const [what, otherwise] = CALLS[hazard.kind] ?? ['ROAD SHUT', 'BRAKE'];
  return {
    what,
    action: hazard.shift ? 'SHIFT' : otherwise,
    metres: Math.max(0, Math.round(hazard.distance / 5) * 5),
    left: clamp01(hazard.seconds / CALL_SECONDS),
    urgent: Boolean(hazard.shift) && hazard.seconds < CALL_URGENT,
  };
}

export function createDriveHud({ container = document.body } = {}) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  const root = document.createElement('div');
  root.id = 'drive-hud';
  root.innerHTML = `
    <div class="dh-call" role="status" aria-live="off">
      <div class="dh-what"><span></span><b></b></div>
      <div class="dh-do"></div>
      <div class="dh-left"><i></i></div>
    </div>
    <div class="dh-dash">
      <div class="dh-speed"><b>0</b><span>KM/H</span></div>
      <div>
        <div class="dh-row"><span>HULL</span><div class="dh-track dh-hull"><i></i></div></div>
        <div class="dh-row"><span>BOOST</span><div class="dh-track dh-boost"><i></i></div></div>
      </div>
      <div class="dh-gun">OKAFOR FIRES WHERE YOU LOOK</div>
    </div>`;
  container.append(root);
  const q = (s) => root.querySelector(s);
  const el = {
    call: q('.dh-call'), what: q('.dh-what span'), metres: q('.dh-what b'), action: q('.dh-do'), left: q('.dh-left i'),
    speed: q('.dh-speed b'), hull: q('.dh-hull'), hullBar: q('.dh-hull i'), boostBar: q('.dh-boost i'), gun: q('.dh-gun'),
  };

  const onFoot = (on) => document.getElementById('hud')?.classList.toggle('at-wheel', !on);

  // The page is only touched where something changed.
  const last = {};
  const put = (key, value, write) => {
    if (last[key] === value) return;
    last[key] = value;
    write(value);
  };
  const text = (key, value) => put(key, value, (v) => (el[key].textContent = v));
  const bar = (key, value) => put(key, Math.round(value * 200) / 200, (v) => (el[key].style.transform = `scaleX(${v})`));

  return {
    root,
    setVisible(on) {
      root.classList.toggle('show', Boolean(on));
      onFoot(!on);
    },
    /** `speed` in m/s, `integrity` 0..100, `boost` 0..1. */
    update({ speed = 0, integrity = 100, boost = 1, hazard = null, gunner = false } = {}) {
      text('speed', String(Math.round(Math.abs(speed) * 3.6)));
      bar('hullBar', clamp01(integrity / 100));
      put('low', integrity < 35, (v) => el.hull.classList.toggle('low', v));
      bar('boostBar', clamp01(boost));
      put('gunner', Boolean(gunner), (v) => (el.gun.style.visibility = v ? 'visible' : 'hidden'));
      const call = callFor(hazard);
      put('on', Boolean(call), (v) => el.call.classList.toggle('on', v));
      if (!call) return;
      text('what', call.what);
      text('metres', `${call.metres} M`);
      text('action', call.action);
      bar('left', call.left);
      put('urgent', call.urgent, (v) => el.call.classList.toggle('now', v));
      put('calm', call.action !== 'SHIFT', (v) => el.call.classList.toggle('calm', v));
    },
    dispose() {
      onFoot(true);
      root.remove();
      style.remove();
    },
  };
}
