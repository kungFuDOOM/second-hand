import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math.js';
import { PLAYER_HEALTH_TUNING } from '../player/player.js';
import { QUALITY_MODES } from '../core/settings.js';
import { WEAPON_STATES, WEAPON_TUNING } from '../combat/weapon.js';
import { WEAPON_LABELS, WEAPON_ORDER, slotOf } from '../combat/arsenal.js';
import { SHELL_RELOAD } from '../viewmodel/longGun.js';
import { lateReloadSeconds, lateUnlockNotes } from '../combat/weapons/index.js';

const HITMARKER_DURATION = 0.17;
const KILL_HITMARKER_DURATION = 0.28;
const DENY_VIGNETTE_DURATION = 0.4;
const DENY_VIGNETTE_MAX_ALPHA = 0.15;
const DAMAGE_FLASH_DURATION = 0.34;
const DAMAGE_FLASH_MIN_ALPHA = 0.24;
const DAMAGE_FLASH_MAX_ALPHA = 0.48;
const DAMAGE_ARC_DURATION = 0.85;
const DAMAGE_ARC_POOL_SIZE = 4;

const SCORE_ENEMY_KILL = 100;
const SCORE_HEADSHOT_BONUS = 50;
const SCORE_TARGET_HIT = 25;

// Floating damage numbers, kill popups and the kill feed (ported from the BVS HUD).
const NUMBER_LIFE = 0.75;
const MAX_DAMAGE_NUMBERS = 18;
const FEED_LIFE_MS = 4200;
const MAX_FEED_ENTRIES = 4;
const POPUP_LIFE_MS = 1300;
const RELOAD_SECONDS = Object.freeze({
  smg: { tac: 1.6, empty: 2.4 },
  pistol: { tac: 1.2, empty: 1.6 },
  rail: { tac: 2.0, empty: 2.86 },
  carbine: { tac: 1.85, empty: 2.35 },
  arc: { tac: 1.86, empty: 2.78 },
  launcher: { tac: 2.6, empty: 3.1 },
  lance: { tac: 2.3, empty: 2.9 },
  ...lateReloadSeconds(),
});
/** How long the reload in progress takes. The shotgun's depends on how many shells go in. */
function reloadSeconds(id, wasEmpty, shells) {
  if (id === 'shotgun') return SHELL_RELOAD.intro + shells * SHELL_RELOAD.shell + (wasEmpty ? SHELL_RELOAD.rack : 0);
  const times = RELOAD_SECONDS[id] || RELOAD_SECONDS.smg;
  return wasEmpty ? times.empty : times.tac;
}
const ENEMY_NAMES = Object.freeze({ asf: 'ASF TROOPER', salvage: 'SALVAGE CREW', marksman: 'RECOVERY MARKSMAN' });
const UNLOCK_SECONDS = 5;
const UNLOCK_SEEN_SECONDS = 1.8; // on a phone, with a banner waiting for its place
const UNLOCK_NOTES = Object.freeze({
  shotgun: 'Breaching shotgun. Nine pellets, best inside 6 m.',
  carbine: 'Marksman carbine. One round to the head drops a trooper.',
  rail: 'Rail rifle. One press charges it, then it sends three.',
  arc: 'Arc carbine. Slow and heavy, and each hit jumps to the next man close by.',
  launcher: 'Grenade launcher. Six shells, wide blast. Made for armor and vehicles.',
  lance: 'Thermal lance. Hold the beam on one thing: it burns hotter, and best through machines.',
  ...lateUnlockNotes(),
});
const RIFLE_ICON =
  '<svg class="feed-gun" viewBox="0 0 40 14" aria-hidden="true"><path d="M0 5h9l2-2h8V1h5v2h7v2h9v2h-9v1h-6l1 5h-4l-2-5h-3l-2 4h-4l1-4H9L2 11H0z"/></svg>';
const HEAD_ICON =
  '<svg class="feed-head" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1a6 6 0 0 0-6 6c0 2 1 3.3 2.5 4.2V15h7v-3.8C13 10.3 14 9 14 7a6 6 0 0 0-6-6zM5.5 9a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2zm5 0a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2z" fill-rule="evenodd"/></svg>';

const ARMOR_ABSORB_FLASH = 0.3;
const ARMOR_PICKUP_FLASH = 0.7;
const AMMO_PICKUP_FLASH = 0.65;
const RADIO_LIFE_MS = 7000;
const MAX_RADIO_LINES = 3;
const BANNER_SECONDS = 3.2;
const HINT_SECONDS = 6;

// Radar and compass (ported from the BVS minimap and compass strip).
const RADAR_SIZE = 180;
const RADAR_SCALE = 2.3; // pixels per metre, so the rim is about 39 m out
const RADAR_ORANGE = '#f7931a';
const COMPASS_W = 720;
const COMPASS_H = 52;
const COMPASS_SPAN = 120; // degrees across the strip
const COMPASS_THREAT_RANGE = 38;
const COMPASS_PIP_Y = 41;
const COMPASS_PIP_RADIUS = 4.2;
const COMPASS_ATTACK_RADIUS = 5.4;
const COMPASS_EDGE_PAD = 12;
const COMPASS_PIP_COLOR = '#ff3b30';
const COMPASS_ATTACK_HALO = 'rgba(255, 59, 48, 0.38)';
const COMPASS_POINTS = Object.freeze({ 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' });

const TETHER_TICKS = 2; // as many as there are crossings at once
const TETHER_LANDED_SECONDS = 0.6;
const TETHER_SNAPPED_SECONDS = 0.45;

const _projectVec = new THREE.Vector3();

/** Clockwise angle from where the player looks to (x, z): 0 ahead, a quarter turn to the right. */
export function bearingTo(player, x, z) {
  const dx = x - player.pos.x;
  const dz = z - player.pos.z;
  const s = Math.sin(player.yaw);
  const c = Math.cos(player.yaw);
  return Math.atan2(dx * c - dz * s, -dx * s - dz * c);
}

// SVG dial circumference for r = 10 circle: 2 * PI * 10.
const DIAL_CIRCUMFERENCE = 2 * Math.PI * 10;

const TIMELINE_COPY = Object.freeze({
  0: Object.freeze({
    tag: 'THEN',
    sub: '26 SEP 2411',
  }),
  1: Object.freeze({
    tag: 'NOW',
    sub: 'MERROW ARC 2650',
  }),
});

const RELOAD_PROMPTS = Object.freeze({
  kbm: 'RELOAD [R]',
  gamepad: 'RELOAD [X / SQUARE]',
  touch: 'TAP RELOAD',
});

const SHIFT_HINTS = Object.freeze({
  kbm: 'Q',
  gamepad: 'Y',
  touch: '',
});

/**
 * Creates the SECOND HAND military sci-fi DOM HUD and settings overlay:
 * - Safe-area aware layout for desktop, gamepad, and touch (never overlaps touch buttons)
 * - Armor bar above the health bar, flashing on absorbed hits and pickups
 * - Health bar with damage flash, trailing drain, regen indicator, and calm low-health vignette
 * - Large mag / small reserve ammo readout, low-ammo warning, and device-correct RELOAD prompt
 * - Shift timeline badge (THEN 26 SEP 2411 gold / NOW MERROW ARC 2650 teal), 0.18 s lockout fill,
 *   red flash on denial, and subtle max 0.15 alpha red edge vignette pulse
 * - Dynamic spread crosshair (hidden in ADS), THEN gold dot / NOW hollow teal ring pip,
 *   white hitmarker / red X killmarker, and pooled directional damage arcs
 * - Top-center kills and score, AREA CLEAR banner when all enemies in both timelines are dead,
 *   death/respawn screen, and photosensitivity/quality/sensitivity settings drawer
 */
export function createHud({
  container = document.getElementById('hud'),
  playOverlay = document.getElementById('play-overlay'),
  settings,
  input,
  player,
  shift,
  weapon,
  post,
  events,
  getEnemies = null,
  getPickups = null,
  getCamera = null,
  getCollision = null,
  getTimeline = () => 0,
  isPlaying = () => true,
  onSettingsOpenChange = null,
  onInspect = null,
} = {}) {
  const root = container;
  if (!root) {
    throw new Error('HUD mount container #hud not found');
  }

  root.innerHTML = `
    <div id="hud-vignette-damage" class="hud-vignette hud-vignette-damage" aria-hidden="true"></div>
    <div id="hud-vignette-low-health" class="hud-vignette hud-vignette-low-health" aria-hidden="true"></div>
    <div id="hud-vignette-deny" class="hud-vignette hud-vignette-deny" aria-hidden="true"></div>

    <div id="hud-topleft" class="hud-topleft">
      <canvas id="hud-radar" class="hud-radar" width="180" height="180" aria-label="Radar"></canvas>
      <div id="hud-mission" class="hud-mission">
        <div id="hud-shift" class="hud-panel hud-shift is-then" data-timeline="THEN">
          <div class="hud-shift-dial" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="24" height="24">
              <circle class="hud-dial-track" cx="12" cy="12" r="10"></circle>
              <circle
                id="hud-shift-dial-arc"
                class="hud-dial-arc"
                cx="12"
                cy="12"
                r="10"
                stroke-dasharray="${DIAL_CIRCUMFERENCE.toFixed(2)}"
                stroke-dashoffset="0"
              ></circle>
              <circle class="hud-dial-core" cx="12" cy="12" r="2.2"></circle>
            </svg>
          </div>
          <div class="hud-shift-copy">
            <div class="hud-shift-row">
              <span id="hud-timeline-tag" class="hud-timeline-tag">THEN</span>
              <span id="hud-shift-hint" class="hud-keycap">Q</span>
              <span id="hud-shift-status" class="hud-shift-status" hidden>DENIED</span>
            </div>
            <div id="hud-timeline-sub" class="hud-timeline-sub">26 SEP 2411</div>
            <div class="hud-shift-lockout-track">
              <div id="hud-shift-lockout-fill" class="hud-shift-lockout-fill"></div>
            </div>
          </div>
        </div>

        <div id="hud-objective" class="hud-panel hud-objective" hidden>
          <span id="hud-objective-kicker" class="hud-objective-kicker">OBJECTIVE</span>
          <span id="hud-objective-text" class="hud-objective-text"></span>
        </div>

        <div id="hud-radio" class="hud-radio" aria-live="off"></div>
      </div>
    </div>

    <div id="hud-topcenter" class="hud-topcenter">
      <canvas id="hud-compass" class="hud-compass" width="720" height="52" aria-hidden="true"></canvas>
      <div id="hud-progress" class="hud-progress" hidden>
        <label><span id="hud-progress-label">PROGRESS</span> <b id="hud-progress-num">0%</b></label>
        <div class="hud-progress-track"><i id="hud-progress-fill" class="hud-progress-fill"></i></div>
      </div>
    </div>

    <div id="hud-topright" class="hud-topright">
      <div id="hud-combat-strip" class="hud-panel hud-combat-strip">
        <div class="hud-stat">
          <span class="hud-stat-label">SCORE</span>
          <span id="hud-score" class="hud-stat-value hud-stat-score">0000</span>
        </div>
        <div class="hud-stat">
          <span class="hud-stat-label">KILLS</span>
          <span id="hud-kills" class="hud-stat-value">0 / 6</span>
        </div>
      </div>
      <div id="hud-feed" class="hud-feed"></div>
    </div>

    <div id="hud-banner" class="hud-banner" aria-hidden="true">
      <h2 id="hud-banner-title" class="hud-banner-title"></h2>
      <p id="hud-banner-sub" class="hud-banner-sub"></p>
    </div>

    <div id="hud-unlock" class="hud-unlock" role="status" aria-live="polite" hidden>
      <span id="hud-unlock-slot" class="hud-unlock-slot">3</span>
      <div class="hud-unlock-copy">
        <span class="hud-unlock-kicker">NEW WEAPON</span>
        <b id="hud-unlock-name" class="hud-unlock-name"></b>
        <span id="hud-unlock-note" class="hud-unlock-note"></span>
      </div>
    </div>

    <div id="hud-area-clear" class="hud-area-clear" hidden>
      <div class="hud-area-clear-title">AREA CLEAR</div>
      <div class="hud-area-clear-sub">ALL HOSTILES NEUTRALIZED</div>
    </div>

    <div id="hud-deny-banner" class="hud-deny-banner" hidden>
      <span id="hud-deny-banner-text" class="hud-deny-banner-text"></span>
    </div>

    <div id="hud-reticle-layer" class="hud-reticle-layer" aria-hidden="true">
      <div id="hud-damage-arcs" class="hud-damage-arcs"></div>
      <div id="hud-tether-ticks" class="hud-damage-arcs"></div>

      <div id="hud-crosshair" class="hud-crosshair is-then">
        <span class="xhair-tick xhair-t"></span>
        <span class="xhair-tick xhair-r"></span>
        <span class="xhair-tick xhair-b"></span>
        <span class="xhair-tick xhair-l"></span>
        <span id="hud-crosshair-pip" class="xhair-pip"></span>
      </div>

      <div id="hud-hitmarker" class="hud-hitmarker" hidden>
        <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
          <g class="hm-shadow">
            <line x1="8" y1="8" x2="17" y2="17"></line>
            <line x1="40" y1="8" x2="31" y2="17"></line>
            <line x1="8" y1="40" x2="17" y2="31"></line>
            <line x1="40" y1="40" x2="31" y2="31"></line>
          </g>
          <g class="hm-stroke">
            <line x1="8" y1="8" x2="17" y2="17"></line>
            <line x1="40" y1="8" x2="31" y2="17"></line>
            <line x1="8" y1="40" x2="17" y2="31"></line>
            <line x1="40" y1="40" x2="31" y2="31"></line>
          </g>
          <circle class="hm-ring" cx="24" cy="24" r="20"></circle>
        </svg>
      </div>

      <div id="hud-numbers" class="hud-numbers"></div>
      <div id="hud-popups" class="hud-popups"></div>
    </div>

    <div id="hud-hint" class="hud-hint" aria-live="polite" hidden></div>

    <div id="hud-vitals" class="hud-vitals">
    <div id="hud-armor" class="hud-panel hud-health hud-armor">
      <div class="hud-health-icon" aria-hidden="true">
        <svg viewBox="0 0 16 16"><path d="M8 1l5.5 2v4.5c0 3.4-2.2 6-5.5 7.5-3.3-1.5-5.5-4.1-5.5-7.5V3z"/></svg>
      </div>
      <div class="hud-health-main">
        <div class="hud-health-header">
          <span class="hud-label">ARMOR</span>
        </div>
        <div class="hud-health-track">
          <div id="hud-armor-fill" class="hud-health-fill"></div>
        </div>
      </div>
      <span id="hud-armor-value" class="hud-health-value">50</span>
    </div>

    <div id="hud-health" class="hud-panel hud-health">
      <div class="hud-health-icon" aria-hidden="true">
        <svg viewBox="0 0 16 16"><path d="M6 1.5h4v4.5h4.5v4H10v4.5H6V10H1.500V6H6z"/></svg>
      </div>
      <div class="hud-health-main">
        <div class="hud-health-header">
          <span class="hud-label">INTEGRITY</span>
          <span id="hud-health-regen-tag" class="hud-regen-tag" hidden>REGEN</span>
        </div>
        <div class="hud-health-track">
          <div id="hud-health-trail" class="hud-health-trail"></div>
          <div id="hud-health-fill" class="hud-health-fill"></div>
        </div>
      </div>
      <span id="hud-health-value" class="hud-health-value">100</span>
    </div>
    </div>

    <div id="hud-ammo" class="hud-panel hud-ammo">
      <div id="hud-reload-prompt" class="hud-reload-prompt" hidden>RELOAD [R]</div>
      <div class="hud-ammo-top">
        <span id="hud-weapon-name" class="hud-label">SEXTON-45</span>
        <span id="hud-weapon-state" class="hud-weapon-state" hidden>RELOADING</span>
      </div>
      <div id="hud-slots" class="hud-slots" aria-hidden="true">${WEAPON_ORDER.map((id) => `<i data-weapon="${id}">${slotOf(id)}</i>`).join('')}</div>
      <div id="hud-reload-bar" class="hud-reload-bar" hidden><i id="hud-reload-bar-fill"></i></div>
      <div class="hud-ammo-counts">
        <span id="hud-ammo-mag" class="hud-ammo-mag">30</span>
        <span class="hud-ammo-sep">/</span>
        <span id="hud-ammo-reserve" class="hud-ammo-reserve">240</span>
      </div>
    </div>

    <div id="hud-death-screen" class="hud-death-screen" hidden>
      <div class="hud-death-card">
        <div class="hud-death-kicker">ESC-2 BIO-LINK INTERRUPTED</div>
        <div class="hud-death-title">SIGNAL LOST</div>
        <div id="hud-death-sub" class="hud-death-sub">REDEPLOYING TO MERROW BLOCK</div>
        <div class="hud-death-bar-track">
          <div id="hud-death-bar-fill" class="hud-death-bar-fill"></div>
        </div>
      </div>
    </div>
  `;

  // Query cached DOM nodes.
  const elVigDamage = root.querySelector('#hud-vignette-damage');
  const elVigLowHealth = root.querySelector('#hud-vignette-low-health');
  const elVigDeny = root.querySelector('#hud-vignette-deny');

  const elShift = root.querySelector('#hud-shift');
  const elShiftDialArc = root.querySelector('#hud-shift-dial-arc');
  const elTimelineTag = root.querySelector('#hud-timeline-tag');
  const elTimelineSub = root.querySelector('#hud-timeline-sub');
  const elShiftHint = root.querySelector('#hud-shift-hint');
  const elShiftStatus = root.querySelector('#hud-shift-status');
  const elShiftLockoutFill = root.querySelector('#hud-shift-lockout-fill');

  const elKills = root.querySelector('#hud-kills');
  const elScore = root.querySelector('#hud-score');
  const elAreaClear = root.querySelector('#hud-area-clear');
  const elObjective = root.querySelector('#hud-objective');
  const elObjectiveKicker = root.querySelector('#hud-objective-kicker');
  const elObjectiveText = root.querySelector('#hud-objective-text');
  const elDenyBanner = root.querySelector('#hud-deny-banner');
  const elDenyBannerText = root.querySelector('#hud-deny-banner-text');

  const elDamageArcs = root.querySelector('#hud-damage-arcs');
  const elCrosshair = root.querySelector('#hud-crosshair');
  const elCrosshairPip = root.querySelector('#hud-crosshair-pip');
  const elHitmarker = root.querySelector('#hud-hitmarker');

  const elRadar = root.querySelector('#hud-radar');
  const radarCtx = elRadar ? elRadar.getContext('2d') : null;
  const elCompass = root.querySelector('#hud-compass');
  const compassCtx = elCompass ? elCompass.getContext('2d') : null;
  const elRadio = root.querySelector('#hud-radio');
  const elProgress = root.querySelector('#hud-progress');
  const elProgressLabel = root.querySelector('#hud-progress-label');
  const elProgressNum = root.querySelector('#hud-progress-num');
  const elProgressFill = root.querySelector('#hud-progress-fill');
  const elBanner = root.querySelector('#hud-banner');
  const elBannerTitle = root.querySelector('#hud-banner-title');
  const elBannerSub = root.querySelector('#hud-banner-sub');
  const elHint = root.querySelector('#hud-hint');
  const elUnlock = root.querySelector('#hud-unlock');
  const elUnlockSlot = root.querySelector('#hud-unlock-slot');
  const elUnlockName = root.querySelector('#hud-unlock-name');
  const elUnlockNote = root.querySelector('#hud-unlock-note');
  const elSlots = [...root.querySelectorAll('#hud-slots [data-weapon]')];
  const elHealth = root.querySelector('#hud-health');
  const elHealthValue = root.querySelector('#hud-health-value');
  const elHealthRegenTag = root.querySelector('#hud-health-regen-tag');
  const elHealthTrail = root.querySelector('#hud-health-trail');
  const elHealthFill = root.querySelector('#hud-health-fill');

  const elArmor = root.querySelector('#hud-armor');
  const elArmorValue = root.querySelector('#hud-armor-value');
  const elArmorFill = root.querySelector('#hud-armor-fill');

  const elAmmo = root.querySelector('#hud-ammo');
  const elReloadPrompt = root.querySelector('#hud-reload-prompt');
  const elReloadBar = root.querySelector('#hud-reload-bar');
  const elReloadBarFill = root.querySelector('#hud-reload-bar-fill');
  const elNumbers = root.querySelector('#hud-numbers');
  const elPopups = root.querySelector('#hud-popups');
  const elFeed = root.querySelector('#hud-feed');
  const elWeaponState = root.querySelector('#hud-weapon-state');
  const elWeaponName = root.querySelector('#hud-weapon-name');
  const elAmmoMag = root.querySelector('#hud-ammo-mag');
  const elAmmoReserve = root.querySelector('#hud-ammo-reserve');

  const elDeathScreen = root.querySelector('#hud-death-screen');
  const elDeathBarFill = root.querySelector('#hud-death-bar-fill');

  // Build pooled directional damage arc indicators (zero per-hit DOM allocation).
  const damageArcSlots = [];
  for (let i = 0; i < DAMAGE_ARC_POOL_SIZE; i++) {
    const slotEl = document.createElement('div');
    slotEl.className = 'hud-damage-arc';
    slotEl.hidden = true;
    slotEl.innerHTML = '<span class="hud-damage-arc-wedge"></span>';
    elDamageArcs.appendChild(slotEl);
    damageArcSlots.push({
      el: slotEl,
      timer: 0,
      yaw: 0,
    });
  }
  let nextArcIndex = 0;

  // Tether ticks: where a Recovery trooper is about to arrive. A pointer inside the damage ring, told from it by
  // its shape (a double chevron over a diamond, a cross when the line snaps) as much as by its violet.
  const tetherTicks = Array.from({ length: TETHER_TICKS }, () => {
    const el = document.createElement('div');
    el.className = 'hud-tether-tick';
    el.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;';
    el.hidden = true;
    const shape = (d, name, fill = 'none') =>
      `<g class="${name}" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${d}" stroke="#0a0610" stroke-width="7"/><path d="${d}" stroke="#ffffff" stroke-width="3.6"/><path d="${d}" stroke="#a838ff" stroke-width="2.4" fill="${fill}"/></g>`;
    el.innerHTML = `<svg viewBox="0 0 44 44" width="44" height="44" style="position:absolute;left:-22px;overflow:visible" aria-hidden="true">${shape('M8 16L22 5L36 16M8 25L22 14L36 25', 'tt-point')}${shape('M22 26L28 33L22 40L16 33Z', 'tt-core', '#a838ff')}${shape('M12 12L32 32M32 12L12 32', 'tt-cross')}</svg>`;
    root.querySelector('#hud-tether-ticks').appendChild(el);
    return { el, svg: el.querySelector('svg'), point: [...el.querySelectorAll('.tt-point, .tt-core')], cross: el.querySelector('.tt-cross'), id: null, mode: 'off', x: 0, z: 0, age: 0, seconds: 0, angle: 0 };
  });

  // Build settings & inspect toggle buttons on the play/pause overlay and the settings modal drawer.
  let settingsToggleBtn = null;
  let inspectToggleBtn = null;
  let settingsPanel = null;
  let settingsOpen = false;
  let qualityButtons = [];
  let qualityHintEl = null;
  let flashSliderEl = null;
  let flashValueEl = null;
  let caSliderEl = null;
  let caValueEl = null;
  let shakeSliderEl = null;
  let shakeValueEl = null;
  let hapticsButtons = [];
  let hapticsValueEl = null;
  let holdOpenButtons = [];
  let holdOpenValueEl = null;
  let sensControls = [];
  let volumeControls = [];

  const PERCENT_RANGE = 'min="0" max="100" step="5" value="100"';
  const SENS_RANGE = 'min="0.2" max="3.0" step="0.05" value="1.0"';
  /** One labelled slider row; its ids are settings-<id>-slider and settings-<id>-value. */
  const slider = (id, label, range = PERCENT_RANGE) => `
            <div class="settings-group">
              <div class="settings-row">
                <label for="settings-${id}-slider" class="settings-label">${label}</label>
                <span id="settings-${id}-value" class="settings-value"></span>
              </div>
              <input id="settings-${id}-slider" class="settings-slider" type="range" ${range} />
            </div>`;

  function buildSettingsUi() {
    if (playOverlay) {
      const existingBtn = document.getElementById('settings-toggle');
      if (existingBtn) existingBtn.remove();

      settingsToggleBtn = document.createElement('button');
      settingsToggleBtn.id = 'settings-toggle';
      settingsToggleBtn.type = 'button';
      settingsToggleBtn.className = 'settings-toggle-btn';
      settingsToggleBtn.setAttribute('aria-label', 'Settings');
      settingsToggleBtn.setAttribute('aria-expanded', 'false');
      settingsToggleBtn.innerHTML = `
        <svg class="settings-gear-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Zm7.4-3.2a7.5 7.5 0 0 0-.1-1.2l2-1.5-1.9-3.3-2.4.9a7.6 7.6 0 0 0-2-1.2l-.4-2.5h-3.8l-.4 2.5a7.6 7.6 0 0 0-2 1.2l-2.4-.9-1.9 3.3 2 1.5a7.5 7.5 0 0 0 0 2.4l-2 1.5 1.9 3.3 2.4-.9a7.6 7.6 0 0 0 2 1.2l.4 2.5h3.8l.4-2.5a7.6 7.6 0 0 0 2-1.2l2.4.9 1.9-3.3-2-1.5c.1-.4.1-.8.1-1.2Z"
          />
        </svg>
        <span class="settings-toggle-label">SETTINGS</span>
      `;
      playOverlay.appendChild(settingsToggleBtn);

      const stopOverlayBubble = (ev) => {
        ev.stopPropagation();
      };
      settingsToggleBtn.addEventListener('pointerdown', stopOverlayBubble);
      settingsToggleBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        setSettingsOpen(!settingsOpen);
      });

      const existingInspectBtn = document.getElementById('inspect-toggle');
      if (existingInspectBtn) existingInspectBtn.remove();

      inspectToggleBtn = document.createElement('button');
      inspectToggleBtn.id = 'inspect-toggle';
      inspectToggleBtn.type = 'button';
      inspectToggleBtn.className = 'pause-inspect-btn';
      inspectToggleBtn.setAttribute('aria-label', 'Inspect weapon');
      inspectToggleBtn.textContent = 'INSPECT';
      playOverlay.appendChild(inspectToggleBtn);

      inspectToggleBtn.addEventListener('pointerdown', stopOverlayBubble);
      inspectToggleBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        setSettingsOpen(false);
        if (onInspect) onInspect();
      });
    }

    const existingPanel = document.getElementById('settings-panel');
    if (existingPanel) existingPanel.remove();

    settingsPanel = document.createElement('div');
    settingsPanel.id = 'settings-panel';
    settingsPanel.className = 'settings-backdrop';
    settingsPanel.hidden = true;
    settingsPanel.setAttribute('role', 'dialog');
    settingsPanel.setAttribute('aria-modal', 'true');
    settingsPanel.setAttribute('aria-labelledby', 'settings-panel-title');
    settingsPanel.innerHTML = `
      <div class="settings-card">
        <div class="settings-header">
          <div>
            <div class="settings-kicker">ESC-2 CALIBRATION</div>
            <div id="settings-panel-title" class="settings-title">SETTINGS</div>
          </div>
          <button id="settings-close" type="button" class="settings-close-btn" aria-label="Close settings">CLOSE</button>
        </div>

        <div class="settings-body">
          <section class="settings-section" aria-label="Graphics">
            <h3 class="settings-section-title">GRAPHICS</h3>
            <div class="settings-group">
              <div class="settings-row">
                <span class="settings-label">QUALITY</span>
                <span id="settings-quality-hint" class="settings-value">AUTO (HIGH)</span>
              </div>
              <div class="settings-segmented settings-segmented-4" role="radiogroup" aria-label="Graphics quality">
                ${['Auto', 'Low', 'Medium', 'High'].map((m) => `<button type="button" class="settings-seg-btn" data-quality-mode="${m}">${m.toUpperCase()}</button>`).join('')}
              </div>
            </div>
            ${slider('shake', 'SCREEN SHAKE')}
            ${slider('flash', 'SHIFT FLASH')}
            ${slider('ca', 'CHROMATIC FRINGE')}
          </section>

          <section class="settings-section" aria-label="Audio">
            <h3 class="settings-section-title">AUDIO</h3>
            ${slider('master', 'MASTER')}
            ${slider('sfx', 'SFX')}
            ${slider('voice', 'VOICE')}
            ${slider('music', 'MUSIC')}
            ${slider('ambience', 'AMBIENCE')}
          </section>

          <section class="settings-section settings-section-wide" aria-label="Controls">
            <h3 class="settings-section-title">CONTROLS</h3>
            ${slider('sens', 'MOUSE / STICK SENSITIVITY', SENS_RANGE)}
            ${slider('touch-sens', 'TOUCH SENSITIVITY', SENS_RANGE)}
            <div class="settings-group">
              <div class="settings-row">
                <span class="settings-label">HOLD TO KEEP OPEN</span>
                <span id="settings-hold-open-value" class="settings-value">TOGGLE</span>
              </div>
              <div class="settings-segmented settings-segmented-2" role="radiogroup" aria-label="Hold to keep open">
                <button type="button" class="settings-seg-btn" data-hold-open="on">TOGGLE</button>
                <button type="button" class="settings-seg-btn" data-hold-open="off">HOLD</button>
              </div>
            </div>
            <div class="settings-group">
              <div class="settings-row">
                <span class="settings-label">HAPTICS</span>
                <span id="settings-haptics-value" class="settings-value">ON</span>
              </div>
              <div class="settings-segmented settings-segmented-2" role="radiogroup" aria-label="Haptics">
                <button type="button" class="settings-seg-btn" data-haptics="on">ON</button>
                <button type="button" class="settings-seg-btn" data-haptics="off">OFF</button>
              </div>
            </div>
          </section>
        </div>
      </div>
    `;
    document.body.appendChild(settingsPanel);

    qualityButtons = Array.from(settingsPanel.querySelectorAll('[data-quality-mode]'));
    qualityHintEl = settingsPanel.querySelector('#settings-quality-hint');
    flashSliderEl = settingsPanel.querySelector('#settings-flash-slider');
    flashValueEl = settingsPanel.querySelector('#settings-flash-value');
    caSliderEl = settingsPanel.querySelector('#settings-ca-slider');
    caValueEl = settingsPanel.querySelector('#settings-ca-value');
    shakeSliderEl = settingsPanel.querySelector('#settings-shake-slider');
    shakeValueEl = settingsPanel.querySelector('#settings-shake-value');
    hapticsButtons = Array.from(settingsPanel.querySelectorAll('[data-haptics]'));
    hapticsValueEl = settingsPanel.querySelector('#settings-haptics-value');
    holdOpenButtons = Array.from(settingsPanel.querySelectorAll('[data-hold-open]'));
    holdOpenValueEl = settingsPanel.querySelector('#settings-hold-open-value');
    const bind = ([id, key, setter]) => ({
      key,
      setter,
      slider: settingsPanel.querySelector(`#settings-${id}-slider`),
      value: settingsPanel.querySelector(`#settings-${id}-value`),
    });
    sensControls = [
      ['sens', 'sensitivity', 'setSensitivity'],
      ['touch-sens', 'touchSensitivity', 'setTouchSensitivity'],
    ].map(bind);
    volumeControls = [
      ['master', 'masterVolume', 'setMasterVolume'],
      ['sfx', 'sfxVolume', 'setSfxVolume'],
      ['music', 'musicVolume', 'setMusicVolume'],
      ['voice', 'voiceVolume', 'setVoiceVolume'],
      ['ambience', 'ambienceVolume', 'setAmbienceVolume'],
    ].map(bind);
    const closeBtn = settingsPanel.querySelector('#settings-close');

    settingsPanel.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
    });
    settingsPanel.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (ev.target === settingsPanel) {
        setSettingsOpen(false);
      }
    });

    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      setSettingsOpen(false);
    });

    for (const btn of qualityButtons) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const mode = btn.dataset.qualityMode;
        settings?.setQualityMode?.(mode);
        syncSettingsControls();
      });
    }

    flashSliderEl.addEventListener('input', () => {
      const pct = clamp(Number(flashSliderEl.value) || 0, 0, 100);
      settings?.setFlashIntensity?.(pct / 100);
      settings?.setReducedFlash?.(pct === 0);
      syncSettingsControls();
    });

    caSliderEl.addEventListener('input', () => {
      const pct = clamp(Number(caSliderEl.value) || 0, 0, 100);
      settings?.setCaIntensity?.(pct / 100);
      syncSettingsControls();
    });

    shakeSliderEl.addEventListener('input', () => {
      const pct = clamp(Number(shakeSliderEl.value) || 0, 0, 100);
      settings?.setScreenShake?.(pct / 100);
      syncSettingsControls();
    });

    for (const btn of hapticsButtons) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        settings?.setHaptics?.(btn.dataset.haptics === 'on');
        syncSettingsControls();
      });
    }

    for (const btn of holdOpenButtons) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        settings?.setHoldToKeepOpen?.(btn.dataset.holdOpen === 'on');
        syncSettingsControls();
      });
    }

    for (const { setter, slider } of sensControls) {
      slider.addEventListener('input', () => {
        settings?.[setter]?.(clamp(Number(slider.value) || 1.0, 0.2, 3.0));
        syncSettingsControls();
      });
    }

    for (const { setter, slider } of volumeControls) {
      slider.addEventListener('input', () => {
        settings?.[setter]?.(clamp(Number(slider.value) || 0, 0, 100) / 100);
        syncSettingsControls();
      });
    }

    syncSettingsControls();
  }

  function syncSettingsControls() {
    if (!settings || !settingsPanel) return;
    const snap = settings.snapshot();
    const mode = snap.qualityMode || QUALITY_MODES.AUTO;
    const tier = (snap.quality || 'High').toUpperCase();

    if (qualityHintEl) {
      qualityHintEl.textContent = mode === QUALITY_MODES.AUTO ? `AUTO (${tier})` : mode.toUpperCase();
    }
    for (const btn of qualityButtons) {
      const active = btn.dataset.qualityMode === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    const flashPct = snap.reducedFlash ? 0 : Math.round(clamp(snap.flashIntensity, 0, 1) * 100);
    if (flashSliderEl) flashSliderEl.value = String(flashPct);
    if (flashValueEl) flashValueEl.textContent = `${flashPct}%`;

    const caPct = Math.round(clamp(snap.caIntensity, 0, 1) * 100);
    if (caSliderEl) caSliderEl.value = String(caPct);
    if (caValueEl) caValueEl.textContent = `${caPct}%`;

    const shakePct = Math.round(clamp(snap.screenShake ?? 1, 0, 1) * 100);
    if (shakeSliderEl) shakeSliderEl.value = String(shakePct);
    if (shakeValueEl) shakeValueEl.textContent = `${shakePct}%`;

    const holdOpen = snap.holdToKeepOpen !== false;
    if (holdOpenValueEl) holdOpenValueEl.textContent = holdOpen ? 'TOGGLE' : 'HOLD';
    for (const btn of holdOpenButtons) {
      const active = (btn.dataset.holdOpen === 'on') === holdOpen;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    const hapticsOn = snap.haptics !== false;
    if (hapticsValueEl) hapticsValueEl.textContent = hapticsOn ? 'ON' : 'OFF';
    for (const btn of hapticsButtons) {
      const active = (btn.dataset.haptics === 'on') === hapticsOn;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    for (const { key, slider, value } of sensControls) {
      const sens = clamp(Number(snap[key]) || 1.0, 0.2, 3.0).toFixed(2);
      slider.value = sens;
      value.textContent = `${sens}x`;
    }

    for (const { key, slider, value } of volumeControls) {
      const pct = Math.round(clamp(snap[key] ?? 1, 0, 1) * 100);
      slider.value = String(pct);
      value.textContent = `${pct}%`;
    }
  }

  function setSettingsOpen(open) {
    const next = Boolean(open);
    if (settingsOpen === next) return settingsOpen;
    settingsOpen = next;
    if (settingsPanel) {
      settingsPanel.hidden = !settingsOpen;
    }
    if (settingsToggleBtn) {
      settingsToggleBtn.setAttribute('aria-expanded', settingsOpen ? 'true' : 'false');
    }
    if (settingsOpen) {
      syncSettingsControls();
      settingsPanel?.querySelector('#settings-close')?.focus({ preventScroll: true });
    }
    if (onSettingsOpenChange) {
      onSettingsOpenChange(settingsOpen);
    }
    return settingsOpen;
  }

  function onSettingsKeyDown(ev) {
    if (settingsOpen && ev.code === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      setSettingsOpen(false);
    }
  }
  window.addEventListener('keydown', onSettingsKeyDown, true);

  buildSettingsUi();

  // Runtime HUD feedback state (single source of truth stays in player/weapon/shift/enemies).
  let killsCount = 0;
  let totalEnemies = 6;
  let score = 0;
  let areaClear = false;

  let displayHealthTrail = player ? player.health : PLAYER_HEALTH_TUNING.maxHealth;
  let damageFlashTimer = 0;
  let damageFlashPeak = DAMAGE_FLASH_MIN_ALPHA;
  let damageFlashAlpha = 0;
  let lowHealthIntensity = 0;
  let armorAbsorbTimer = 0;
  let armorPickupTimer = 0;
  let ammoPickupTimer = 0;

  let hitmarkerTimer = 0;
  let hitmarkerDuration = HITMARKER_DURATION;
  let hitmarkerIsKill = false;
  let hitmarkerIsHead = false;
  let hitmarkerCount = 0;

  let denyTimer = 0;
  let denyDuration = DENY_VIGNETTE_DURATION;
  let denyBannerTimer = 0;
  let denyBannerDuration = 2.4;
  let denyBannerText = '';

  let missionActive = false;
  let objectiveVisible = false;
  let objectiveKicker = 'OBJECTIVE';
  let objectiveText = '';
  let lastObjectiveText = '';
  let lastObjectiveKicker = '';
  let lastObjectiveVisible = false;

  let deadActive = false;
  let deathRespawnDelay = PLAYER_HEALTH_TUNING.deathDuration;
  let deathElapsed = 0;

  let smoothedSpreadPx = 8;

  // Cached DOM state to minimize redundant style/text writes per frame.
  let lastTimeline = -1;
  let lastDevice = '';
  let lastHealthText = '';
  let lastArmorText = '';
  let lastAmmoMag = -1;
  const damageNumbers = [];
  let reloadElapsed = 0;
  let reloadWasEmpty = false;
  let reloadTotal = 1;
  let lastSlots = '';
  let wasReloading = false;
  let lastAmmoReserve = -1;
  let lastReloadPromptText = '';
  let lastReloadPromptVisible = false;
  let lastWeaponStateText = '';
  let lastKillsText = '';
  let lastScoreText = '';
  let lastAreaClear = false;
  let lastRegenVisible = false;

  function getFlashScale() {
    if (!settings) return 1.0;
    return settings.state.reducedFlash ? 0.0 : clamp(settings.state.flashIntensity, 0, 1);
  }

  function applyHitmarkerDom() {
    if (hitmarkerTimer <= 0) {
      elHitmarker.hidden = true;
      elHitmarker.classList.remove('is-kill', 'is-head');
      elHitmarker.style.opacity = '0';
      return;
    }
    const norm = clamp(hitmarkerTimer / Math.max(0.01, hitmarkerDuration), 0, 1);
    const scale = hitmarkerIsKill ? 1.04 + 0.32 * norm * norm : 1.0 + 0.18 * norm * norm;
    elHitmarker.hidden = false;
    elHitmarker.classList.toggle('is-kill', hitmarkerIsKill);
    elHitmarker.classList.toggle('is-head', !hitmarkerIsKill && hitmarkerIsHead);
    elHitmarker.style.opacity = clamp(norm * 1.35, 0, 1).toFixed(3);
    elHitmarker.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
  }

  function showDenyMessage(message, duration = 2.4) {
    const clean = typeof message === 'string' ? message.trim() : '';
    if (!clean) {
      denyBannerTimer = 0;
      denyBannerText = '';
      elDenyBanner.hidden = true;
      return;
    }
    denyBannerText = clean;
    denyBannerDuration = Math.max(0.4, Number(duration) || 2.4);
    denyBannerTimer = denyBannerDuration;
    elDenyBannerText.textContent = denyBannerText;
    elDenyBanner.hidden = false;
    elDenyBanner.style.opacity = '1';
  }

  // ---------------------------------------------------------------------------
  // BVS-style radar, compass, mission progress, banner and radio lines
  // ---------------------------------------------------------------------------
  let waypoint = null; // { x, z, timeline } world position of the current objective
  let bannerTimer = 0;
  let hintTimer = 0;
  let progressValue = null;
  let radarBoxSource = null;
  let radarBoxCount = -1;
  let radarBoxes = [];
  let radarEnemyCount = 0;
  let compassEnemyCount = 0;
  let radarPickupCount = 0;
  let radarClock = 0;
  let unlockTimer = 0;

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function setWaypoint(x, z, timeline = null) {
    waypoint = Number.isFinite(x) && Number.isFinite(z) ? { x, z, timeline } : null;
  }

  let thenDate = null; // a mission can be set on another day of 2411
  const timelineSub = (tl) => (tl === 0 && thenDate) || TIMELINE_COPY[tl].sub;
  function setThenDate(text = null) {
    thenDate = text;
    elTimelineSub.textContent = timelineSub(getTimeline() === 1 ? 1 : 0);
  }

  function setProgress(value, label = null) {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      progressValue = null;
      elProgress.hidden = true;
      return;
    }
    progressValue = clamp(value, 0, 1);
    if (label) elProgressLabel.textContent = label;
    elProgressNum.textContent = `${Math.round(progressValue * 100)}%`;
    elProgressFill.style.transform = `scaleX(${progressValue.toFixed(4)})`;
    elProgress.hidden = false;
  }

  /** On a phone there is room for one message at the top: the banner waits its turn there, with its time intact. */
  const bannerWaits = () =>
    root.classList.contains('device-touch') && (unlockTimer > 0 || !elDenyBanner.hidden || !elAreaClear.hidden);

  function banner(title, sub = '', seconds = BANNER_SECONDS) {
    elBannerTitle.textContent = String(title || '');
    elBannerSub.textContent = String(sub || '');
    bannerTimer = Math.max(0.5, Number(seconds) || BANNER_SECONDS);
    elBanner.classList.toggle('show', !bannerWaits());
  }

  /** Takes the banner down early. `immediate` skips the fade, for a screen that is about to cover the HUD. */
  function clearBanner({ immediate = false } = {}) {
    bannerTimer = 0;
    if (immediate) elBanner.style.transition = 'none';
    elBanner.classList.remove('show');
    if (immediate) {
      void elBanner.offsetWidth; // apply the hidden state before the fade comes back
      elBanner.style.transition = '';
    }
  }

  /** The toast for a found weapon: its slot, name and what it is good for. */
  function showUnlock(id) {
    elUnlockSlot.textContent = String(slotOf(id));
    elUnlockName.textContent = WEAPON_LABELS[id] ?? id;
    elUnlockNote.textContent = UNLOCK_NOTES[id] ?? '';
    elUnlock.hidden = false;
    elUnlock.style.animation = 'none';
    void elUnlock.offsetWidth; // restart the entrance when two come close together
    elUnlock.style.animation = '';
    unlockTimer = UNLOCK_SECONDS;
    root.classList.add('has-unlock');
  }

  function clearUnlock() {
    unlockTimer = 0;
    elUnlock.hidden = true;
    root.classList.remove('has-unlock');
  }

  /** One control prompt under the crosshair; stays for `seconds` (Infinity allowed) or until clearHint. */
  function hint(text, seconds = HINT_SECONDS) {
    const clean = typeof text === 'string' ? text.trim() : '';
    hintTimer = clean ? Math.max(0.5, Number(seconds) || HINT_SECONDS) : 0;
    elHint.textContent = clean;
    elHint.hidden = !clean;
  }

  function clearHint() {
    hint('');
  }

  function radio(speaker, text, seconds = RADIO_LIFE_MS / 1000) {
    if (!text) return;
    pushTimed(
      elRadio,
      `<b>${escapeHtml(speaker || 'ESC-2')}</b><span>${escapeHtml(text)}</span>`,
      'hud-radio-line',
      Math.max(1000, seconds * 1000),
      MAX_RADIO_LINES
    );
  }

  function refreshRadarBoxes() {
    const world = getCollision ? getCollision() : null;
    if (!world || !Array.isArray(world.boxes)) {
      radarBoxes = [];
      radarBoxSource = null;
      radarBoxCount = -1;
      return;
    }
    if (world === radarBoxSource && world.boxes.length === radarBoxCount) return;
    radarBoxSource = world;
    radarBoxCount = world.boxes.length;
    radarBoxes = [];
    for (let i = 0; i < world.boxes.length; i++) {
      const b = world.boxes[i];
      if (b.tag === 'floor' || b.tag === 'ceiling') continue;
      if (b.maxY - b.minY < 0.8 || b.minY > 1.4) continue;
      const w = b.maxX - b.minX;
      const d = b.maxZ - b.minZ;
      if (w > 90 || d > 90) continue;
      const wall = b.tag === 'solid' || b.tag === 'bulkhead' || b.tag === 'bound' || b.tag === 'door';
      radarBoxes.push({ x: b.minX, z: b.minZ, w, d, wall });
    }
  }

  function drawRadar(dt) {
    if (!radarCtx || !player) return;
    radarClock += dt;
    refreshRadarBoxes();
    const g = radarCtx;
    const S = RADAR_SIZE;
    const yaw = player.yaw;
    const px = player.pos.x;
    const pz = player.pos.z;
    const tl = getTimeline() === 1 ? 1 : 0;
    const accent = tl === 1 ? '#46d8d2' : '#f4b942';
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = 'rgba(12,14,18,.74)';
    g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    g.rotate(yaw);
    g.scale(RADAR_SCALE, RADAR_SCALE);
    g.translate(-px, -pz);
    const reach = S / 2 / RADAR_SCALE + 4;
    for (let i = 0; i < radarBoxes.length; i++) {
      const b = radarBoxes[i];
      if (b.x > px + reach + b.w || b.x + b.w < px - reach || b.z > pz + reach + b.d || b.z + b.d < pz - reach) continue;
      g.fillStyle = b.wall ? 'rgba(170,182,196,.5)' : 'rgba(150,160,172,.26)';
      g.fillRect(b.x, b.z, b.w, b.d);
    }
    const dot = (x, z, r, c) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, z, r, 0, Math.PI * 2);
      g.fill();
    };
    // Pickups of the active timeline under the hostiles: armor as small blue dots, a found weapon in gold.
    radarPickupCount = 0;
    const pickupItems = getPickups?.()?.items || [];
    for (let i = 0; i < pickupItems.length; i++) {
      const p = pickupItems[i];
      if (!p.available || p.timeline !== tl || Math.hypot(p.x - px, p.z - pz) > reach) continue;
      radarPickupCount += 1;
      if (p.kind === 'weapon') dot(p.x, p.z, 3.6, 'rgba(255,196,84,.35)');
      dot(p.x, p.z, p.kind === 'weapon' ? 2.4 : 1.9, p.kind === 'weapon' ? '#ffc454' : '#5db4ff');
    }
    // Hostiles of the active timeline, as red dots (attackers glow).
    radarEnemyCount = 0;
    const enemyMgr = getEnemies ? getEnemies() : null;
    const list = enemyMgr ? enemyMgr.getList() : null;
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.state === 'DEAD' || e.timeline !== tl || !e.position) continue;
        const dx = e.position.x - px;
        const dz = e.position.z - pz;
        if (dx * dx + dz * dz > (reach * reach)) continue;
        radarEnemyCount += 1;
        if (e.state === 'ATTACK') dot(e.position.x, e.position.z, 4.6, 'rgba(255,53,38,.35)');
        dot(e.position.x, e.position.z, 2.6, '#ff3526');
      }
    }
    g.restore();

    // Objective ping: gold ring, pinned to the rim while it is out of range.
    if (waypoint) {
      const dx = (waypoint.x - px) * RADAR_SCALE;
      const dz = (waypoint.z - pz) * RADAR_SCALE;
      const c = Math.cos(yaw);
      const sn = Math.sin(yaw);
      const k = Math.min(1, (S / 2 - 15) / (Math.hypot(dx, dz) || 1));
      const x = S / 2 + (dx * c - dz * sn) * k;
      const y = S / 2 + (dx * sn + dz * c) * k;
      const t = (radarClock * 1.3) % 1;
      g.strokeStyle = '#ffd34a';
      g.fillStyle = '#ffd34a';
      g.globalAlpha = 1;
      g.lineWidth = 3.5;
      g.beginPath();
      g.arc(x, y, 9, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1 - t;
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(x, y, 9 + t * 13, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
      g.beginPath();
      g.arc(x, y, 3.5, 0, Math.PI * 2);
      g.fill();
    }

    // Player arrow, rim and north mark.
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(S / 2, S / 2 - 8);
    g.lineTo(S / 2 + 5.5, S / 2 + 6);
    g.lineTo(S / 2, S / 2 + 3);
    g.lineTo(S / 2 - 5.5, S / 2 + 6);
    g.fill();
    g.strokeStyle = RADAR_ORANGE;
    g.globalAlpha = 0.85;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;
    // Timeline tick on the rim: THEN gold, NOW teal.
    g.fillStyle = accent;
    g.beginPath();
    g.arc(S / 2, 3, 3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = RADAR_ORANGE;
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N', S / 2 + Math.sin(yaw) * 78, S / 2 - Math.cos(yaw) * 78);
  }

  function drawCompass() {
    if (!compassCtx || !player) return;
    const g = compassCtx;
    const W = COMPASS_W;
    const H = COMPASS_H;
    const here = ((((-player.yaw * 180) / Math.PI) % 360) + 360) % 360;
    const xOf = (deg) => W / 2 + (((((deg - here) % 360) + 540) % 360) - 180) * (W / COMPASS_SPAN);
    g.clearRect(0, 0, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let d = 0; d < 360; d += 15) {
      const x = xOf(d);
      if (x < 0 || x > W) continue;
      g.globalAlpha = 1 - Math.pow(Math.abs(x - W / 2) / (W / 2), 3);
      g.fillStyle = '#eef2f5';
      if (COMPASS_POINTS[d]) {
        g.font = d % 90 ? 'bold 20px sans-serif' : 'bold 28px sans-serif';
        g.fillText(COMPASS_POINTS[d], x, 20);
      } else {
        g.fillRect(x - 1, 14, 2, 12);
      }
    }
    g.globalAlpha = 1;
    if (waypoint) {
      const bearing = (Math.atan2(waypoint.x - player.pos.x, player.pos.z - waypoint.z) * 180) / Math.PI;
      const x = clamp(xOf(bearing), 12, W - 12);
      g.fillStyle = '#ffd34a';
      g.beginPath();
      g.moveTo(x - 9, 33);
      g.lineTo(x + 9, 33);
      g.lineTo(x, 49);
      g.fill();
    }
    compassEnemyCount = 0;
    const enemyMgr = getEnemies ? getEnemies() : null;
    const list = enemyMgr && enemyMgr.getList ? enemyMgr.getList() : null;
    if (Array.isArray(list)) {
      const px = player.pos.x;
      const pz = player.pos.z;
      const tl = getTimeline() === 1 ? 1 : 0;
      const maxRangeSq = COMPASS_THREAT_RANGE * COMPASS_THREAT_RANGE;
      const minX = COMPASS_EDGE_PAD;
      const maxX = W - COMPASS_EDGE_PAD;
      const pipY = COMPASS_PIP_Y;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.state === 'DEAD' || e.timeline !== tl || !e.position) continue;
        const dx = e.position.x - px;
        const dz = e.position.z - pz;
        if (dx * dx + dz * dz > maxRangeSq) continue;
        const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
        const rawX = xOf(bearing);
        const attacking = e.state === 'ATTACK';
        if (!attacking && (rawX < minX || rawX > maxX)) continue;
        const x = attacking ? clamp(rawX, minX, maxX) : rawX;
        compassEnemyCount += 1;
        if (attacking) {
          g.fillStyle = COMPASS_ATTACK_HALO;
          g.beginPath();
          g.arc(x, pipY, COMPASS_ATTACK_RADIUS + 3.6, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = COMPASS_PIP_COLOR;
          g.beginPath();
          g.moveTo(x, pipY - COMPASS_ATTACK_RADIUS);
          g.lineTo(x + COMPASS_ATTACK_RADIUS, pipY);
          g.lineTo(x, pipY + COMPASS_ATTACK_RADIUS);
          g.lineTo(x - COMPASS_ATTACK_RADIUS, pipY);
          g.closePath();
          g.fill();
        } else {
          g.fillStyle = COMPASS_PIP_COLOR;
          g.beginPath();
          g.arc(x, pipY, COMPASS_PIP_RADIUS, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    g.fillStyle = RADAR_ORANGE;
    g.fillRect(W / 2 - 1.5, 0, 3, 9);
  }

  function setMissionActive(active) {
    missionActive = Boolean(active);
    if (!missionActive) {
      objectiveVisible = false;
      objectiveText = '';
      waypoint = null;
      setProgress(null);
    }
    syncDom();
  }

  function setObjective(text, { kicker = 'OBJECTIVE', visible = true } = {}) {
    objectiveText = typeof text === 'string' ? text.trim() : '';
    objectiveKicker = typeof kicker === 'string' && kicker.trim() ? kicker.trim() : 'OBJECTIVE';
    objectiveVisible = Boolean(visible && objectiveText.length > 0);
    syncDom();
  }

  function applyDenyDom() {
    const shiftLocked = Boolean(shift?.isLocked?.());
    elShift.classList.toggle('is-locked', shiftLocked);

    if (denyBannerTimer > 0 && denyBannerText) {
      const bNorm = clamp(denyBannerTimer / Math.max(0.01, denyBannerDuration), 0, 1);
      const bOpacity = bNorm < 0.2 ? bNorm / 0.2 : 1.0;
      elDenyBanner.hidden = false;
      elDenyBanner.style.opacity = bOpacity.toFixed(3);
    } else {
      elDenyBanner.hidden = true;
      elDenyBanner.style.opacity = '0';
    }

    if (denyTimer <= 0) {
      elVigDeny.style.opacity = '0';
      elShift.classList.remove('is-denied');
      if (shiftLocked) {
        elShiftStatus.textContent = 'LOCKED';
        elShiftStatus.hidden = false;
      } else {
        elShiftStatus.textContent = 'DENIED';
        elShiftStatus.hidden = true;
      }
      return;
    }
    const norm = clamp(denyTimer / Math.max(0.01, denyDuration), 0, 1);
    // Subtle red edge vignette pulse capped at ~0.15 alpha, scaled by photosensitivity setting.
    const pulse = 0.78 + 0.22 * Math.sin(norm * Math.PI * 5);
    const scale = Math.max(getFlashScale(), settings?.state?.reducedFlash ? 0.25 : 0.35);
    const alpha = Math.min(DENY_VIGNETTE_MAX_ALPHA, DENY_VIGNETTE_MAX_ALPHA * norm * pulse * scale);
    elVigDeny.style.opacity = alpha.toFixed(4);
    elShift.classList.add('is-denied');
    elShiftStatus.textContent = shiftLocked ? 'LOCKED' : 'DENIED';
    elShiftStatus.hidden = false;
  }

  function applyDamageArcsDom() {
    for (let i = 0; i < damageArcSlots.length; i++) {
      const slot = damageArcSlots[i];
      if (slot.timer <= 0) {
        if (!slot.el.hidden) slot.el.hidden = true;
        continue;
      }
      const norm = clamp(slot.timer / DAMAGE_ARC_DURATION, 0, 1);
      slot.el.hidden = false;
      slot.el.style.opacity = (norm * 0.92).toFixed(3);
      slot.el.style.transform = `translate(-50%, -50%) rotate(${slot.yaw.toFixed(4)}rad)`;
    }
  }

  function startTetherTick(ev) {
    if (!ev?.pos) return;
    const tick = tetherTicks.find((t) => t.id === ev.id && t.mode !== 'off') ?? tetherTicks.find((t) => t.mode === 'off') ?? tetherTicks.reduce((a, b) => (b.age > a.age ? b : a));
    Object.assign(tick, { id: ev.id, mode: 'wind', x: ev.pos.x, z: ev.pos.z, age: 0, seconds: ev.seconds || 0.4 });
    applyTetherTicksDom();
  }
  /** The crossing is over: 'landed' keeps pointing for a moment, 'snapped' shows the cross, 'off' just goes. */
  function endTetherTick(ev, mode) {
    const tick = tetherTicks.find((t) => t.id === ev?.id && t.mode === 'wind');
    if (!tick) return;
    Object.assign(tick, { mode, age: 0, seconds: mode === 'landed' ? TETHER_LANDED_SECONDS : TETHER_SNAPPED_SECONDS });
    if (ev.pos) Object.assign(tick, { x: ev.pos.x, z: ev.pos.z });
    applyTetherTicksDom();
  }
  function updateTetherTicks(dt) {
    for (const tick of tetherTicks) {
      if (tick.mode === 'off') continue;
      tick.age += dt;
      // A wind up waits for its own end; the slack only covers a lost event.
      if (tick.age >= tick.seconds + (tick.mode === 'wind' ? 2 : 0)) tick.mode = 'off';
    }
  }
  function applyTetherTicksDom() {
    for (const tick of tetherTicks) {
      const { el, svg, mode } = tick;
      if (mode === 'off' || !player) {
        if (!el.hidden) el.hidden = true;
        continue;
      }
      tick.angle = bearingTo(player, tick.x, tick.z);
      const t = clamp(tick.age / tick.seconds, 0, 1);
      // It closes in on the crosshair as he comes through, and stays clear of the damage ring outside it.
      const reach = mode === 'wind' ? lerp(80, 62, t) : 62;
      const size = root.classList.contains('device-touch') ? 1.2 : 1;
      el.hidden = false;
      el.style.transform = `rotate(${tick.angle.toFixed(4)}rad)`;
      el.style.opacity = (mode === 'wind' ? 1 : 1 - t * t).toFixed(3);
      svg.style.top = `${(-reach * size).toFixed(1)}px`;
      svg.style.transform = `scale(${(size * (mode === 'landed' ? 1.2 - 0.2 * t : 0.8 + 0.2 * t)).toFixed(3)})`;
      for (const g of tick.point) g.style.display = mode === 'snapped' ? 'none' : '';
      tick.cross.style.display = mode === 'snapped' ? '' : 'none';
    }
  }

  function applyDeathDom() {
    elDeathScreen.hidden = !deadActive;
    root.classList.toggle('is-dead', deadActive);
    if (deadActive) {
      const progress = clamp(
        player && player.dead ? player.deathProgress : deathElapsed / Math.max(0.1, deathRespawnDelay),
        0,
        1
      );
      elDeathBarFill.style.transform = `scaleX(${(1 - progress).toFixed(4)})`;
    } else {
      elDeathBarFill.style.transform = 'scaleX(1)';
    }
  }

  function syncEnemyClearState() {
    const enemyMgr = getEnemies ? getEnemies() : null;
    if (!enemyMgr) return;
    const list = enemyMgr.getList();
    if (!Array.isArray(list) || list.length === 0) {
      if (missionActive) {
        killsCount = 0;
        totalEnemies = 0;
        areaClear = false;
      }
      return;
    }
    totalEnemies = list.length;
    let deadCount = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i].state === 'DEAD') deadCount += 1;
    }
    killsCount = deadCount;
    areaClear = !missionActive && totalEnemies > 0 && deadCount >= totalEnemies;
  }

  function pushTimed(list, html, className, lifeMs, maxChildren) {
    const el = document.createElement('div');
    el.className = className;
    el.innerHTML = html;
    list.appendChild(el);
    while (list.children.length > maxChildren) list.firstChild.remove();
    setTimeout(() => el.remove(), lifeMs);
  }

  function spawnDamageNumber(point, amount, isHead) {
    if (!point || !Number.isFinite(amount)) return;
    const el = document.createElement('span');
    el.textContent = String(amount);
    if (isHead) el.className = 'is-head';
    elNumbers.appendChild(el);
    damageNumbers.push({
      el,
      x: point.x,
      y: point.y,
      z: point.z,
      t: NUMBER_LIFE,
      dx: (Math.random() - 0.5) * 30,
    });
    if (damageNumbers.length > MAX_DAMAGE_NUMBERS) damageNumbers.shift().el.remove();
  }

  function updateDamageNumbers(dt) {
    if (damageNumbers.length === 0) return;
    const camera = getCamera ? getCamera() : null;
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    for (let i = damageNumbers.length - 1; i >= 0; i--) {
      const n = damageNumbers[i];
      n.t -= dt;
      if (n.t <= 0) {
        n.el.remove();
        damageNumbers.splice(i, 1);
        continue;
      }
      let visible = false;
      if (camera) {
        _projectVec.set(n.x, n.y, n.z).project(camera);
        if (_projectVec.z < 1 && Math.abs(_projectVec.x) < 1.1 && Math.abs(_projectVec.y) < 1.1) {
          const sx = (_projectVec.x * 0.5 + 0.5) * w - w * 0.5 + n.dx;
          const sy = (-_projectVec.y * 0.5 + 0.5) * h - h * 0.5 - (NUMBER_LIFE - n.t) * 60;
          n.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
          visible = true;
        }
      }
      n.el.style.opacity = visible ? clamp(n.t * 2.5, 0, 1).toFixed(2) : '0';
    }
  }

  function clearTransientFeedback() {
    for (const n of damageNumbers) n.el.remove();
    damageNumbers.length = 0;
    elFeed.innerHTML = '';
    elPopups.innerHTML = '';
  }

  function syncDom() {
    const device = input ? input.activeDevice : 'kbm';
    if (device !== lastDevice) {
      lastDevice = device;
      root.classList.toggle('device-touch', device === 'touch');
      root.classList.toggle('device-gamepad', device === 'gamepad');
      root.classList.toggle('device-kbm', device === 'kbm');
      const hint = SHIFT_HINTS[device] ?? 'Q';
      elShiftHint.textContent = hint;
      elShiftHint.hidden = !hint;
    }

    // Hide active gameplay chrome cleanly behind the title/pause overlay when not in test mode,
    // while keeping the death screen or active gameplay HUD crisp during play.
    const activePlay = Boolean(isPlaying ? isPlaying() : true);
    root.classList.toggle('hud-paused', !activePlay);

    // 1. Timeline & Shift lockout meter.
    const tl = getTimeline() === 1 ? 1 : 0;
    if (tl !== lastTimeline) {
      lastTimeline = tl;
      const copy = TIMELINE_COPY[tl];
      const isNow = tl === 1;
      elTimelineTag.textContent = copy.tag;
      elTimelineSub.textContent = timelineSub(tl);
      elShift.dataset.timeline = copy.tag;
      elShift.classList.toggle('is-now', isNow);
      elShift.classList.toggle('is-then', !isNow);
      elCrosshair.classList.toggle('is-now', isNow);
      elCrosshair.classList.toggle('is-then', !isNow);
    }

    const shiftState = shift ? shift.getState() : null;
    const lockoutProgress = shiftState ? clamp(shiftState.lockoutProgress, 0, 1) : 1;
    const inLockout = shiftState ? shiftState.lockoutTimer > 0 : false;
    elShift.classList.toggle('is-lockout', inLockout);
    elShiftLockoutFill.style.transform = `scaleX(${lockoutProgress.toFixed(4)})`;
    const dashOffset = DIAL_CIRCUMFERENCE * (1 - lockoutProgress);
    elShiftDialArc.style.strokeDashoffset = dashOffset.toFixed(2);
    applyDenyDom();

    // 2. Health bar, damage flash, regen sheen, low-health vignette.
    const hp = player ? clamp(player.health, 0, player.maxHealth) : 100;
    const maxHp = player ? Math.max(1, player.maxHealth) : 100;
    const hpRatio = clamp(hp / maxHp, 0, 1);
    const trailRatio = clamp(Math.max(hp, displayHealthTrail) / maxHp, 0, 1);
    const hpInt = Math.ceil(hp);
    const hpText = String(hpInt);
    if (hpText !== lastHealthText) {
      lastHealthText = hpText;
      elHealthValue.textContent = hpText;
    }

    const isLowHealth = hp > 0 && hp <= PLAYER_HEALTH_TUNING.lowHealthThreshold;
    const isMidHealth = hp > PLAYER_HEALTH_TUNING.lowHealthThreshold && hp <= 55;
    const isRegenerating =
      player &&
      !player.dead &&
      hp < maxHp &&
      player.timeSinceDamage >= PLAYER_HEALTH_TUNING.regenDelay;

    elHealthFill.style.transform = `scaleX(${hpRatio.toFixed(4)})`;
    elHealthTrail.style.transform = `scaleX(${trailRatio.toFixed(4)})`;
    elHealth.classList.toggle('is-low', isLowHealth);
    elHealth.classList.toggle('is-mid', isMidHealth);
    elHealth.classList.toggle('is-regen', Boolean(isRegenerating));
    elHealth.classList.toggle('is-damaged', damageFlashTimer > 0);
    if (Boolean(isRegenerating) !== lastRegenVisible) {
      lastRegenVisible = Boolean(isRegenerating);
      elHealthRegenTag.hidden = !lastRegenVisible;
    }

    // 2b. Armor bar: always visible, greyed out when empty, flashes on absorb and pickup.
    const armor = player ? clamp(player.armor, 0, player.maxArmor) : 0;
    const armorText = String(Math.ceil(armor));
    if (armorText !== lastArmorText) {
      lastArmorText = armorText;
      elArmorValue.textContent = armorText;
    }
    elArmorFill.style.transform = `scaleX(${(armor / Math.max(1, player?.maxArmor ?? 1)).toFixed(4)})`;
    elArmor.classList.toggle('is-empty', armor <= 0);
    elArmor.classList.toggle('is-absorb', armorAbsorbTimer > 0);
    elArmor.classList.toggle('is-pickup', armorPickupTimer > 0);

    if (damageFlashTimer > 0) {
      const norm = clamp(damageFlashTimer / DAMAGE_FLASH_DURATION, 0, 1);
      const flashScale = Math.max(getFlashScale(), settings?.state?.reducedFlash ? 0.25 : 0.35);
      damageFlashAlpha = clamp(
        damageFlashPeak * Math.pow(norm, 1.4) * flashScale,
        0,
        DAMAGE_FLASH_MAX_ALPHA
      );
    } else {
      damageFlashAlpha = 0;
    }
    elVigDamage.style.opacity = damageFlashAlpha.toFixed(4);
    elVigLowHealth.style.opacity = clamp(lowHealthIntensity * 0.24, 0, 0.24).toFixed(4);

    // 3. Ammo readout, low-ammo warning, weapon state machine, device-correct RELOAD prompt.
    const emptyHands = Boolean(weapon) && (!weapon.unlocked || weapon.unlocked.length === 0);
    elAmmo.hidden = emptyHands;
    elAmmo.style.visibility = emptyHands ? 'hidden' : '';
    elAmmo.style.pointerEvents = emptyHands ? 'none' : '';
    const mag = weapon ? weapon.ammo : WEAPON_TUNING.magSize;
    const reserve = weapon ? weapon.reserve : WEAPON_TUNING.maxReserve;
    const magSize = weapon ? weapon.magSize : WEAPON_TUNING.magSize;
    const weaponFsm = weapon ? weapon.state : WEAPON_STATES.IDLE;
    const weaponName = (weapon?.name ?? WEAPON_TUNING.name).toUpperCase();
    if (elWeaponName.textContent !== weaponName) elWeaponName.textContent = weaponName;
    const slots = `${weapon?.active}:${weapon?.unlocked}`;
    if (slots !== lastSlots) {
      lastSlots = slots;
      for (const el of elSlots) {
        el.hidden = Boolean(weapon) && !weapon.unlocked.includes(el.dataset.weapon);
        el.classList.toggle('active', el.dataset.weapon === weapon?.active);
      }
    }
    const isReloading = weaponFsm === WEAPON_STATES.RELOADING || Boolean(weapon?.reloading);

    if (mag !== lastAmmoMag) {
      lastAmmoMag = mag;
      elAmmoMag.textContent = String(mag);
    }
    if (reserve !== lastAmmoReserve) {
      lastAmmoReserve = reserve;
      elAmmoReserve.textContent = String(reserve);
    }

    const lowThreshold = Math.max(3, Math.round(magSize * 0.27));
    elAmmo.classList.toggle('is-low', mag > 0 && mag <= lowThreshold);
    elAmmo.classList.toggle('is-empty', mag === 0);
    elAmmo.classList.toggle('is-reloading', isReloading);
    elAmmo.classList.toggle('is-pickup', ammoPickupTimer > 0);

    if (isReloading && !wasReloading) {
      reloadWasEmpty = mag === 0;
      reloadTotal = reloadSeconds(weapon?.active, reloadWasEmpty, Math.min(magSize - mag, reserve));
    }
    wasReloading = isReloading;
    elReloadBar.hidden = !isReloading;
    if (isReloading) {
      elReloadBarFill.style.transform = `scaleX(${clamp(reloadElapsed / reloadTotal, 0, 1).toFixed(3)})`;
    } else {
      reloadElapsed = 0;
    }

    const stateLabel = isReloading ? 'RELOADING' : weaponFsm === WEAPON_STATES.EQUIP ? 'EQUIP' : '';
    if (stateLabel !== lastWeaponStateText) {
      lastWeaponStateText = stateLabel;
      elWeaponState.textContent = stateLabel;
      elWeaponState.hidden = !stateLabel;
    }

    const showReloadPrompt = mag === 0 && !isReloading && !deadActive;
    const promptText = reserve > 0 ? RELOAD_PROMPTS[device] || RELOAD_PROMPTS.kbm : 'NO AMMO';
    if (showReloadPrompt !== lastReloadPromptVisible || promptText !== lastReloadPromptText) {
      lastReloadPromptVisible = showReloadPrompt;
      lastReloadPromptText = promptText;
      elReloadPrompt.textContent = promptText;
      elReloadPrompt.hidden = !showReloadPrompt;
    }

    // 4. Kills, score, and AREA CLEAR banner.
    syncEnemyClearState();
    const killsText = `${killsCount} / ${totalEnemies}`;
    if (killsText !== lastKillsText) {
      lastKillsText = killsText;
      elKills.textContent = killsText;
    }
    const scoreText = String(score).padStart(4, '0');
    if (scoreText !== lastScoreText) {
      lastScoreText = scoreText;
      elScore.textContent = scoreText;
    }
    if (areaClear !== lastAreaClear) {
      lastAreaClear = areaClear;
      elAreaClear.hidden = !areaClear;
    }

    // 4b. Mission objective strip (compact single-line objective when mission is active).
    if (objectiveVisible !== lastObjectiveVisible) {
      lastObjectiveVisible = objectiveVisible;
      elObjective.hidden = !objectiveVisible;
    }
    if (objectiveKicker !== lastObjectiveKicker) {
      lastObjectiveKicker = objectiveKicker;
      elObjectiveKicker.textContent = objectiveKicker;
    }
    if (objectiveText !== lastObjectiveText) {
      lastObjectiveText = objectiveText;
      elObjectiveText.textContent = objectiveText;
    }

    // 5. Dynamic crosshair (opens with spread, tightens & hides in ADS, reflects weapon state).
    const adsBlend = player ? clamp(player.adsBlend, 0, 1) : 0;
    const spreadRad = weapon ? weapon.spread : WEAPON_TUNING.hipSpreadBase;
    const targetGapPx = clamp(5.5 + spreadRad * 460 * (1 - adsBlend * 0.65), 4.5, 36);
    smoothedSpreadPx = targetGapPx;
    elCrosshair.style.setProperty('--xhair-gap', `${smoothedSpreadPx.toFixed(1)}px`);

    const adsFade = 1 - clamp((adsBlend - 0.35) / 0.38, 0, 1);
    const stateFade =
      weaponFsm === WEAPON_STATES.RELOADING || weaponFsm === WEAPON_STATES.SPRINT_LOCK ? 0.42 : 1.0;
    const xhairOpacity = deadActive || !activePlay ? 0 : adsFade * stateFade;
    elCrosshair.style.opacity = xhairOpacity.toFixed(3);
    elCrosshair.classList.toggle('is-ads-hidden', adsBlend > 0.72 || deadActive);

    // 6. Hitmarker, directional damage arcs, and death screen.
    applyHitmarkerDom();
    applyDamageArcsDom();
    applyTetherTicksDom();
    applyDeathDom();
  }

  // Event wiring: U7b events (hitmarker, kill, playerDamaged, playerDied, playerRespawned) + shift events.
  const unsubs = [];

  if (events) {
    unsubs.push(
      events.on('hitmarker', (ev) => {
        hitmarkerIsKill = Boolean(ev?.killed);
        hitmarkerIsHead = Boolean(ev?.isHead);
        hitmarkerDuration = hitmarkerIsKill ? KILL_HITMARKER_DURATION : HITMARKER_DURATION;
        hitmarkerTimer = hitmarkerDuration;
        hitmarkerCount += 1;
        if (ev?.kind === 'steel-plate') {
          score += SCORE_TARGET_HIT;
        }
        applyHitmarkerDom();
        syncDom();
      })
    );

    unsubs.push(
      events.on('hit', (ev) => {
        spawnDamageNumber(ev?.point, ev?.damage, Boolean(ev?.isHead));
      })
    );

    unsubs.push(
      events.on('kill', (ev) => {
        const points = SCORE_ENEMY_KILL + (ev?.isHead ? SCORE_HEADSHOT_BONUS : 0);
        const faction = (ev?.target?.role === 'marksman' && 'marksman') || ev?.target?.getState?.().faction || (ev?.timeline === 1 ? 'salvage' : 'asf');
        const victim = ENEMY_NAMES[faction];
        pushTimed(
          elFeed,
          `<b>YOU</b>${RIFLE_ICON}${ev?.isHead ? HEAD_ICON : ''}<em>${victim}</em>`,
          `feed-entry${ev?.isHead ? ' is-head' : ''}`,
          FEED_LIFE_MS,
          MAX_FEED_ENTRIES
        );
        pushTimed(
          elPopups,
          `<b>+${points}</b>${ev?.isHead ? '<small>HEADSHOT</small>' : ''}`,
          `hud-popup${ev?.isHead ? ' is-head' : ''}`,
          POPUP_LIFE_MS,
          3
        );
        score += points;
        syncEnemyClearState();
        syncDom();
      })
    );

    unsubs.push(
      events.on('tetherTelegraph', startTetherTick),
      events.on('tetherArrive', (ev) => endTetherTick(ev, 'landed')),
      events.on('tetherSnap', (ev) => endTetherTick(ev, 'snapped')),
      events.on('tetherCancel', (ev) => endTetherTick(ev, 'off'))
    );
    unsubs.push(
      events.on('playerDamaged', (ev) => {
        const amount = Number(ev?.amount) || 0;
        const absorbed = Number(ev?.absorbed) || 0;
        const hitNorm = clamp((amount - absorbed * 0.55) / 30, 0, 1);
        damageFlashPeak = lerp(DAMAGE_FLASH_MIN_ALPHA, DAMAGE_FLASH_MAX_ALPHA, hitNorm);
        damageFlashTimer = DAMAGE_FLASH_DURATION;
        if (ev?.absorbed > 0) armorAbsorbTimer = ARMOR_ABSORB_FLASH;
        const slot = damageArcSlots[nextArcIndex];
        nextArcIndex = (nextArcIndex + 1) % damageArcSlots.length;
        slot.timer = DAMAGE_ARC_DURATION;
        slot.yaw = Number(ev?.yaw) || 0;
        applyDamageArcsDom();
        syncDom();
      })
    );

    unsubs.push(
      events.on('pickup', (ev) => {
        if (ev?.kind === 'armor') {
          armorPickupTimer = ARMOR_PICKUP_FLASH;
          pushTimed(elPopups, `<b>+${Math.round(ev.amount)} ARMOR</b>`, 'hud-popup is-armor', POPUP_LIFE_MS, 3);
          syncDom();
          return;
        }
        if (ev?.kind === 'weapon') {
          showUnlock(ev.weapon);
          syncDom();
          return;
        }
        if (ev?.kind === 'ammo') {
          ammoPickupTimer = AMMO_PICKUP_FLASH;
          const parts = [];
          if (ev.smg > 0) parts.push(`+${Math.round(ev.smg)} SMG`);
          if (ev.pistol > 0) parts.push(`+${Math.round(ev.pistol)} PISTOL`);
          if (ev.shotgun > 0) parts.push(`+${ev.shotgun} SHELLS`);
          if (ev.carbine > 0) parts.push(`+${ev.carbine} DMR`);
          if (ev.rail > 0) parts.push(`+${ev.rail} RAIL`);
          if (ev.arc > 0) parts.push(`+${Math.round(ev.arc)} ARC`);
          if (ev.launcher > 0) parts.push(`+${ev.launcher} 40MM`);
          if (ev.lance > 0) parts.push(`+${ev.lance} FUEL`);
          const label = ev.restock
            ? 'AMMO RESTOCKED'
            : parts.length > 0
              ? parts.join(' / ')
              : `+${Math.round(ev.amount || 0)} AMMO`;
          pushTimed(elPopups, `<b>${label}</b>`, 'hud-popup is-ammo', POPUP_LIFE_MS, 3);
          syncDom();
        }
      })
    );

    unsubs.push(
      events.on('playerDied', (ev) => {
        deadActive = true;
        deathRespawnDelay = Number(ev?.respawnDelay) || PLAYER_HEALTH_TUNING.deathDuration;
        deathElapsed = 0;
        hitmarkerTimer = 0;
        applyDeathDom();
        syncDom();
      })
    );

    unsubs.push(
      events.on('playerRespawned', () => {
        reset({ preserveSettings: true });
        syncDom();
      })
    );
  }

  if (shift) {
    unsubs.push(
      shift.on('shift', () => {
        denyTimer = 0;
        syncDom();
      })
    );
    unsubs.push(
      shift.on('deny', (ev) => {
        denyDuration = Number(ev?.duration) || DENY_VIGNETTE_DURATION;
        denyTimer = denyDuration;
        if (ev?.message) {
          showDenyMessage(ev.message, ev.messageDuration ?? 2.4);
        }
        applyDenyDom();
        syncDom();
      })
    );
  }

  if (settings) {
    unsubs.push(
      settings.onChange(() => {
        syncSettingsControls();
        applyDenyDom();
      })
    );
  }

  let canvas2dAccum = 1 / 30;

  function tick(dt) {
    if (dt > 0) {
      if (wasReloading) reloadElapsed += dt;
      if (bannerTimer > 0) {
        const waits = bannerWaits();
        if (!waits) bannerTimer = Math.max(0, bannerTimer - dt);
        elBanner.classList.toggle('show', !waits && bannerTimer > 0);
        // A found weapon has been seen after a moment, and does not hold up what to do next.
        if (waits && unlockTimer > 0 && unlockTimer < UNLOCK_SECONDS - UNLOCK_SEEN_SECONDS) clearUnlock();
      }
      if (hintTimer > 0) {
        hintTimer = Math.max(0, hintTimer - dt);
        if (hintTimer <= 0) clearHint();
      }
      if (unlockTimer > 0) {
        unlockTimer = Math.max(0, unlockTimer - dt);
        if (unlockTimer <= 0) clearUnlock();
      }
      updateDamageNumbers(dt);
      if (hitmarkerTimer > 0) {
        hitmarkerTimer = Math.max(0, hitmarkerTimer - dt);
      }
      if (denyTimer > 0) {
        denyTimer = Math.max(0, denyTimer - dt);
      }
      if (denyBannerTimer > 0) {
        denyBannerTimer = Math.max(0, denyBannerTimer - dt);
        if (denyBannerTimer <= 0) {
          denyBannerText = '';
        }
      }
      if (damageFlashTimer > 0) {
        damageFlashTimer = Math.max(0, damageFlashTimer - dt);
      }
      if (armorAbsorbTimer > 0) armorAbsorbTimer = Math.max(0, armorAbsorbTimer - dt);
      if (armorPickupTimer > 0) armorPickupTimer = Math.max(0, armorPickupTimer - dt);
      if (ammoPickupTimer > 0) ammoPickupTimer = Math.max(0, ammoPickupTimer - dt);
      for (let i = 0; i < damageArcSlots.length; i++) {
        if (damageArcSlots[i].timer > 0) {
          damageArcSlots[i].timer = Math.max(0, damageArcSlots[i].timer - dt);
        }
      }
      updateTetherTicks(dt);
      if (deadActive) {
        deathElapsed = Math.min(deathRespawnDelay, deathElapsed + dt);
      }

      const hp = player ? clamp(player.health, 0, player.maxHealth) : 100;
      if (displayHealthTrail > hp) {
        displayHealthTrail = damp(displayHealthTrail, hp, 4.5, dt);
        if (displayHealthTrail - hp < 0.25) displayHealthTrail = hp;
      } else {
        displayHealthTrail = hp;
      }

      const targetLowHealth =
        player && !player.dead && hp > 0 && hp <= PLAYER_HEALTH_TUNING.lowHealthThreshold
          ? clamp(
              (PLAYER_HEALTH_TUNING.lowHealthThreshold - hp) /
                PLAYER_HEALTH_TUNING.lowHealthThreshold +
                0.25,
              0,
              1
            )
          : 0;
      lowHealthIntensity = damp(lowHealthIntensity, targetLowHealth, 6.0, dt);
      if (lowHealthIntensity < 0.002) lowHealthIntensity = 0;
      post?.setLowHealth?.(lowHealthIntensity);
    }

    // Keep dead flag aligned if simulation resets player directly.
    if (player && !player.dead && deadActive) {
      deadActive = false;
    }

    syncDom();
    if (!root.classList.contains('hud-paused')) {
      const step = dt > 0 ? dt : 0;
      canvas2dAccum += step;
      // Throttle 2D radar/compass canvas redraws to ~30 Hz (saves 50-75% WebKit canvas upload overhead at 60-120 fps).
      if (canvas2dAccum >= 1 / 30 || step === 0) {
        drawRadar(canvas2dAccum);
        drawCompass();
        canvas2dAccum = 0;
      }
    }
  }

  function reset() {
    clearTransientFeedback();
    clearBanner();
    elRadio.innerHTML = '';
    clearHint();
    clearUnlock();
    killsCount = 0;
    score = 0;
    areaClear = false;
    displayHealthTrail = player ? player.health : PLAYER_HEALTH_TUNING.maxHealth;
    damageFlashTimer = 0;
    damageFlashPeak = DAMAGE_FLASH_MIN_ALPHA;
    damageFlashAlpha = 0;
    armorAbsorbTimer = 0;
    armorPickupTimer = 0;
    ammoPickupTimer = 0;
    lowHealthIntensity = 0;
    hitmarkerTimer = 0;
    hitmarkerIsKill = false;
    hitmarkerIsHead = false;
    denyTimer = 0;
    denyBannerTimer = 0;
    denyBannerText = '';
    deadActive = Boolean(player?.dead);
    deathElapsed = 0;
    for (let i = 0; i < damageArcSlots.length; i++) {
      damageArcSlots[i].timer = 0;
      damageArcSlots[i].el.hidden = true;
    }
    for (const tick of tetherTicks) tick.mode = 'off';
    applyTetherTicksDom();
    post?.setLowHealth?.(0);
    syncDom();
  }

  // Cutscenes hide the whole HUD (and the settings / inspect buttons) while the director plays.
  let cinematic = false;
  function setCinematic(on) {
    cinematic = Boolean(on);
    root.classList.toggle('hud-cinematic', cinematic);
    document.body.classList.toggle('sh-cinematic', cinematic);
  }

  function getState() {
    const tl = getTimeline() === 1 ? 1 : 0;
    return {
      hudHidden: cinematic,
      timeline: tl,
      timelineLabel: TIMELINE_COPY[tl].tag,
      timelineSub: timelineSub(tl),
      health: Number((player ? player.health : 100).toFixed(2)),
      armor: Number((player ? player.armor : 0).toFixed(2)),
      ammo: lastAmmoMag,
      reserve: lastAmmoReserve,
      weaponState: weapon ? weapon.getState().state : WEAPON_STATES.IDLE,
      kills: killsCount,
      totalEnemies,
      score,
      areaClear,
      hitmarkerVisible: !elHitmarker.hidden,
      hitmarkerIsKill,
      hitmarkerCount,
      denyActive: denyTimer > 0,
      denyMessageVisible: denyBannerTimer > 0 && denyBannerText.length > 0,
      denyMessage: denyBannerTimer > 0 ? denyBannerText : '',
      missionActive,
      objectiveVisible,
      objective: objectiveVisible ? objectiveText : '',
      deathScreenVisible: !elDeathScreen.hidden,
      settingsOpen,
      reloadPromptVisible: !elReloadPrompt.hidden,
      reloadPromptText: elReloadPrompt.textContent || '',
      lowHealthIntensity: Number(lowHealthIntensity.toFixed(3)),
      damageFlashAlpha: Number(damageFlashAlpha.toFixed(4)),
      tetherTicks: tetherTicks.filter((t) => t.mode !== 'off').map((t) => ({ id: t.id, mode: t.mode, angle: Number(t.angle.toFixed(3)) })),
      radarEnemies: radarEnemyCount,
      compassEnemies: compassEnemyCount,
      radarPickups: radarPickupCount,
      radarBoxes: radarBoxes.length,
      waypoint: waypoint ? { x: waypoint.x, z: waypoint.z } : null,
      progress: progressValue,
      bannerVisible: elBanner.classList.contains('show'),
      bannerTitle: elBannerTitle.textContent || '',
      radioLines: elRadio.children.length,
      unlockVisible: !elUnlock.hidden,
      unlockName: elUnlock.hidden ? '' : elUnlockName.textContent,
      hintVisible: !elHint.hidden,
      hint: elHint.textContent || '',
    };
  }

  function dispose() {
    window.removeEventListener('keydown', onSettingsKeyDown, true);
    for (const unsub of unsubs) {
      unsub();
    }
    unsubs.length = 0;
    if (settingsToggleBtn && settingsToggleBtn.parentNode) {
      settingsToggleBtn.parentNode.removeChild(settingsToggleBtn);
    }
    if (inspectToggleBtn && inspectToggleBtn.parentNode) {
      inspectToggleBtn.parentNode.removeChild(inspectToggleBtn);
    }
    if (settingsPanel && settingsPanel.parentNode) {
      settingsPanel.parentNode.removeChild(settingsPanel);
    }
    root.innerHTML = '';
  }

  // Initial synchronous DOM sync so HUD is ready on frame 0.
  syncDom();

  return {
    tick,
    sync: syncDom,
    reset,
    setMissionActive,
    setObjective,
    setWaypoint,
    setProgress,
    setThenDate,
    setMeter(meter) {
      const dial = elShift.querySelector('.hud-shift-dial');
      if (!dial) return;
      if (!meter) {
        dial.style.removeProperty('--meter');
        elShift.classList.remove('has-meter');
        return;
      }
      elShift.classList.add('has-meter');
      dial.style.setProperty('--meter', String(clamp(meter.value ?? 0, 0, 1)));
      elShift.dataset.meter = meter.kind ?? '';
      elShift.dataset.meterState = meter.state ?? 'idle';
    },
    banner,
    showUnlock,
    clearUnlock,
    clearBanner,
    radio,
    hint,
    clearHint,
    showDenyMessage,
    setSettingsOpen,
    setCinematic,
    get settingsOpen() {
      return settingsOpen;
    },
    getState,
    dispose,
  };
}
