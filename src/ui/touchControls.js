import { clamp } from '../core/math.js';
import { shapeStick } from '../core/feelMath.js';

const STICK_RADIUS = 46;
const STICK_DEADZONE = 0.1;
const STICK_CURVE = 1.4; // a small push is a careful walk, the rim is full speed
const STICK_LEASH = 1.6; // radii the thumb may wander before the stick comes along, so turning back is never a long way
const MAX_TOUCH_LOOK_STEP = 400;
const AMMO_INSPECT_HOLD_MS = 500;
const AMMO_INSPECT_MOVE_TOLERANCE_PX = 20;
// Sprint is the stick pushed to the rim, forward or forward and to the side, with hysteresis so a wobbling thumb does
// not flicker: [how far out, how much of it forward].
const SPRINT_ON = [0.93, 0.74];
const SPRINT_OFF = [0.78, 0.55];

const HOLD_ACTIONS = ['fire', 'shift', 'jump', 'reload', 'pause', 'use'];
const SWAP_HOLD_MS = 300;
const TOGGLE_ACTIONS = ['ads', 'crouch'];
// Tap buttons that act on release and never reach the input command (music on/off).
const TAP_ACTIONS = ['mute'];

const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const line = (d, width) =>
  `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ICONS = {
  fire: svg('<path d="M12 2c2.4 2.2 3.2 5 3.2 8v7H8.8v-7c0-3 .8-5.8 3.2-8zM8.8 19h6.4v3H8.8z"/>'),
  scope: svg(
    `<circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="1.3"/>${line('M12 1.5v6M12 16.5v6M1.5 12h6M16.5 12h6', 1.8)}`
  ),
  jump: svg(line('M5 12l7-7 7 7M5 19l7-7 7 7', 2.4)),
  crouch: svg(line('M5 5l7 7 7-7M5 12l7 7 7-7', 2.4)),
  swap: svg(
    line('M4 8h11l3 3M15 5l3 3-3 3', 2.2) + line('M20 16H9l-3-3M9 19l-3-3 3-3', 2.2)
  ),
  reload: svg(
    line('M19 10a7.3 7.3 0 0 0-13.2-2M5 14a7.3 7.3 0 0 0 13.2 2M5.4 3.5v4.8h4.8M18.6 20.5v-4.8h-4.8', 2.2)
  ),
  shift: svg(line('M5 8h13M14 4l4 4-4 4M19 16H6M10 12l-4 4 4 4', 2.2)),
};

const BUTTON_SPECS = [
  { action: 'fire', label: 'FIRE', className: 'touch-btn touch-btn-fire touch-btn-lfire', icon: ICONS.fire, ariaLabel: 'Fire', lookDrag: false },
  { action: 'fire', label: 'FIRE', className: 'touch-btn touch-btn-fire touch-btn-rfire', icon: ICONS.fire, ariaLabel: 'Fire and look', lookDrag: true },
  { action: 'ads', label: 'AIM', className: 'touch-btn touch-btn-aim', icon: ICONS.scope, ariaLabel: 'Aim', alias: 'aim' },
  { action: 'shift', label: 'SHIFT', className: 'touch-btn touch-btn-shift', icon: ICONS.shift, ariaLabel: 'Shift timeline' },
  { action: 'jump', label: 'JUMP', className: 'touch-btn touch-btn-jump', icon: ICONS.jump, ariaLabel: 'Jump' },
  { action: 'crouch', label: 'CROUCH', className: 'touch-btn touch-btn-crouch', icon: ICONS.crouch, ariaLabel: 'Crouch' },
  { action: 'reload', label: 'RLD', className: 'touch-btn touch-btn-reload', icon: ICONS.reload, ariaLabel: 'Reload' },
  { action: 'weaponNext', label: 'SWAP', className: 'touch-btn touch-btn-swap', icon: ICONS.swap, ariaLabel: 'Swap weapon' },
  { action: 'use', label: 'USE', className: 'touch-btn touch-btn-use', ariaLabel: 'Use' },
  { action: 'mute', label: '\u266a', className: 'touch-btn touch-btn-small touch-btn-mute', ariaLabel: 'Music on or off' },
  { action: 'pause', label: 'II', className: 'touch-btn touch-btn-small touch-btn-pause', ariaLabel: 'Pause' },
];

/**
 * Multi-touch mobile HUD controls:
 * - Left-half floating virtual thumbstick (appears under the thumb) with a second fire button above it;
 *   pushed fully forward it sprints
 * - Right-half direct drag look (zero jump on finger land); the big fire button also looks while dragged
 * - Safe-area aware semi-transparent action buttons with independent pointerId tracking
 */
export function createTouchControls({
  container = document.getElementById('touch-controls'),
  onActionPress = null,
  onActionRelease = null,
  onWeaponPicker = null,
} = {}) {
  let shiftLookDrag = false;
  let swapPointerId = null;
  let swapTimerId = 0;
  let swapHeldOpen = false;
  let root = container;
  let ownsRoot = false;
  if (!root && typeof document !== 'undefined') {
    root = document.createElement('div');
    root.id = 'touch-controls';
    root.className = 'touch-controls hidden';
    document.body.appendChild(root);
    ownsRoot = true;
  }

  let visible = false;

  // Virtual thumbstick state (left half).
  let movePointerId = null;
  let stickOriginX = 0;
  let stickOriginY = 0;
  let moveX = 0;
  let moveZ = 0;
  let stickSprint = false;
  const _stick = { x: 0, y: 0 };

  // Look drag state (right half).
  let lookPointerId = null;
  let lookLastX = 0;
  let lookLastY = 0;
  let accumLookDx = 0;
  let accumLookDy = 0;

  // Long-press (0.5 s) on HUD ammo readout triggers weapon inspect on touch.
  let ammoPressPointerId = null;
  let ammoPressStartX = 0;
  let ammoPressStartY = 0;
  let ammoPressTimerId = 0;
  let ammoPressEl = null;

  // Multi-touch button tracking by pointerId.
  const pointerToHoldAction = new Map();
  const holdSets = Object.create(null);
  for (const action of HOLD_ACTIONS) {
    holdSets[action] = new Set();
  }

  const toggles = Object.create(null);
  for (const action of TOGGLE_ACTIONS) {
    toggles[action] = false;
  }

  const buttonEls = Object.create(null);
  const pointerToButton = new Map();
  const lookViaFire = new Map(); // pointerId -> { x, y } for fire buttons dragged to look
  let hintEl = null;

  // Build DOM elements inside #touch-controls.
  let stickBaseEl = null;
  let stickKnobEl = null;

  if (root) {
    root.innerHTML = '';

    stickBaseEl = document.createElement('div');
    stickBaseEl.id = 'touch-stick';
    stickBaseEl.className = 'touch-stick-base';
    stickBaseEl.dataset.touchRole = 'move';

    stickKnobEl = document.createElement('div');
    stickKnobEl.className = 'touch-stick-knob';
    stickBaseEl.appendChild(stickKnobEl);
    root.appendChild(stickBaseEl);

    hintEl = document.createElement('div');
    hintEl.className = 'touch-hint';
    hintEl.innerHTML = 'DRAG TO MOVE<small>push fully forward to sprint</small>';
    root.appendChild(hintEl);

    for (const spec of BUTTON_SPECS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = spec.className;
      if (spec.icon) {
        btn.innerHTML = spec.icon;
      } else {
        btn.textContent = spec.label;
      }
      btn.dataset.touchAction = spec.action;
      if (spec.alias) {
        btn.dataset.touchAlias = spec.alias;
      }
      if (spec.lookDrag) {
        btn.dataset.touchLook = '1';
      }
      btn.setAttribute('aria-label', spec.ariaLabel || spec.label);
      btn.setAttribute('tabindex', '-1');
      root.appendChild(btn);
      (buttonEls[spec.action] ||= []).push(btn);
    }
  }

  const onMuteChanged = (event) => {
    for (const el of buttonEls.mute || []) el.classList.toggle('off', Boolean(event?.detail?.muted));
  };
  if (typeof window !== 'undefined') window.addEventListener('sh-mute-changed', onMuteChanged);

  function updateStickVisual(active, originX = 0, originY = 0, knobDx = 0, knobDy = 0) {
    if (!stickBaseEl || !stickKnobEl) return;
    if (!active) {
      stickBaseEl.classList.remove('active');
      stickBaseEl.style.left = '';
      stickBaseEl.style.top = '';
      stickBaseEl.style.bottom = '';
      stickKnobEl.style.transform = 'translate3d(0px, 0px, 0px)';
      return;
    }

    const halfSize = 62;
    const vw = window.innerWidth || 844;
    const vh = window.innerHeight || 390;
    const maxY = Math.max(halfSize + 8, vh - halfSize - 8);
    const minY = halfSize + 8;
    const clampedX = clamp(originX, halfSize + 8, Math.max(halfSize + 8, vw * 0.5 - halfSize));
    const clampedY = clamp(originY, minY, maxY);

    stickBaseEl.classList.add('active');
    root.classList.add('used');
    stickBaseEl.style.left = `${Math.round(clampedX - halfSize)}px`;
    stickBaseEl.style.top = `${Math.round(clampedY - halfSize)}px`;
    stickBaseEl.style.bottom = 'auto';
    stickKnobEl.style.transform = `translate3d(${knobDx.toFixed(1)}px, ${knobDy.toFixed(1)}px, 0px)`;
  }

  function setToggleState(action, next) {
    const prev = Boolean(toggles[action]);
    if (prev === next) return;
    toggles[action] = next;
    for (const el of buttonEls[action] || []) {
      el.classList.toggle('toggled', next);
      el.setAttribute('aria-pressed', next ? 'true' : 'false');
    }
    if (next) {
      if (onActionPress) onActionPress(action);
    } else if (onActionRelease) {
      onActionRelease(action);
    }
  }

  function cancelAmmoLongPress() {
    if (ammoPressTimerId) {
      clearTimeout(ammoPressTimerId);
      ammoPressTimerId = 0;
    }
    if (ammoPressEl) {
      ammoPressEl.classList.remove('is-inspect-hold');
      ammoPressEl = null;
    }
    ammoPressPointerId = null;
  }

  function findActionButton(target) {
    if (!target || typeof target.closest !== 'function') return null;
    const btn = target.closest('[data-touch-action]');
    if (!btn || (root && !root.contains(btn))) return null;
    return btn;
  }

  function handlePointerDown(event) {
    const btn = findActionButton(event.target);
    if (btn) {
      const action = btn.dataset.touchAction;
      event.preventDefault();

      if (TOGGLE_ACTIONS.includes(action)) {
        const next = !toggles[action];
        setToggleState(action, next);
        // Keep mutually exclusive stances ergonomic on touch.
        if (action === 'crouch' && next) {
          stickSprint = false;
          stickBaseEl?.classList.remove('sprint');
        }
        return true;
      }

      if (TAP_ACTIONS.includes(action)) {
        pointerToButton.set(event.pointerId, btn);
        btn.classList.add('pressed');
        return true;
      }

      if (action === 'weaponNext') {
        pointerToButton.set(event.pointerId, btn);
        btn.classList.add('pressed');
        swapPointerId = event.pointerId;
        swapHeldOpen = false;
        clearTimeout(swapTimerId);
        swapTimerId = window.setTimeout(() => {
          swapTimerId = 0;
          swapHeldOpen = true;
          onWeaponPicker?.(swapPointerId);
        }, SWAP_HOLD_MS);
        return true;
      }

      if (HOLD_ACTIONS.includes(action)) {
        const set = holdSets[action];
        const wasEmpty = set.size === 0;
        set.add(event.pointerId);
        pointerToHoldAction.set(event.pointerId, action);
        pointerToButton.set(event.pointerId, btn);
        btn.classList.add('pressed');
        if (btn.dataset.touchLook === '1' || (action === 'shift' && shiftLookDrag)) {
          lookViaFire.set(event.pointerId, { x: event.clientX, y: event.clientY });
        }
        if (wasEmpty && onActionPress) {
          onActionPress(action);
        }
        return true;
      }
    }

    // Long press (0.5 s) on the HUD ammo readout triggers weapon inspect.
    const ammoArea =
      event.target && typeof event.target.closest === 'function'
        ? event.target.closest('#hud-ammo')
        : null;
    if (ammoArea && ammoPressPointerId === null) {
      event.preventDefault();
      ammoPressPointerId = event.pointerId;
      ammoPressStartX = event.clientX;
      ammoPressStartY = event.clientY;
      ammoPressEl = ammoArea;
      ammoArea.classList.add('is-inspect-hold');
      ammoPressTimerId = window.setTimeout(() => {
        ammoPressTimerId = 0;
        if (ammoPressEl) {
          ammoPressEl.classList.remove('is-inspect-hold');
          ammoPressEl = null;
        }
        ammoPressPointerId = null;
        if (onActionPress) {
          onActionPress('inspect');
        }
      }, AMMO_INSPECT_HOLD_MS);
      return true;
    }

    const vw = window.innerWidth || 844;
    const isLeftHalf = event.clientX < vw * 0.5;

    if (isLeftHalf && movePointerId === null) {
      movePointerId = event.pointerId;
      stickOriginX = event.clientX;
      stickOriginY = event.clientY;
      moveX = 0;
      moveZ = 0;
      updateStickVisual(true, stickOriginX, stickOriginY, 0, 0);
      return true;
    }

    if (!isLeftHalf && lookPointerId === null) {
      lookPointerId = event.pointerId;
      lookLastX = event.clientX;
      lookLastY = event.clientY;
      return true;
    }

    return false;
  }

  function handlePointerMove(event) {
    if (event.pointerId === ammoPressPointerId) {
      const moved = Math.hypot(event.clientX - ammoPressStartX, event.clientY - ammoPressStartY);
      if (moved > AMMO_INSPECT_MOVE_TOLERANCE_PX) {
        cancelAmmoLongPress();
      }
      return true;
    }

    if (event.pointerId === movePointerId) {
      let dx = event.clientX - stickOriginX;
      let dy = event.clientY - stickOriginY;
      let dist = Math.hypot(dx, dy);
      const leash = STICK_RADIUS * STICK_LEASH;
      if (dist > leash) {
        stickOriginX += dx * (1 - leash / dist);
        stickOriginY += dy * (1 - leash / dist);
        dx *= leash / dist;
        dy *= leash / dist;
        dist = leash;
      }
      const clampedDist = Math.min(dist, STICK_RADIUS);
      const nx = dist > 1e-4 ? dx / dist : 0;
      const ny = dist > 1e-4 ? dy / dist : 0;
      const knobDx = nx * clampedDist;
      const knobDy = ny * clampedDist;

      const norm = clampedDist / STICK_RADIUS;
      shapeStick(nx * norm, -ny * norm, STICK_DEADZONE, STICK_CURVE, _stick); // dragging up (-Y) moves forward (+Z)
      moveX = _stick.x;
      moveZ = _stick.y;
      const [rim, forward] = stickSprint ? SPRINT_OFF : SPRINT_ON;
      stickSprint = !toggles.crouch && norm > rim && -ny > forward;
      stickBaseEl?.classList.toggle('sprint', stickSprint);

      updateStickVisual(true, stickOriginX, stickOriginY, knobDx, knobDy);
      return true;
    }

    const fireLook = lookViaFire.get(event.pointerId);
    if (fireLook) {
      const dx = event.clientX - fireLook.x;
      const dy = event.clientY - fireLook.y;
      fireLook.x = event.clientX;
      fireLook.y = event.clientY;
      if (Math.abs(dx) <= MAX_TOUCH_LOOK_STEP && Math.abs(dy) <= MAX_TOUCH_LOOK_STEP) {
        accumLookDx += dx;
        accumLookDy += dy;
      }
      return true;
    }

    if (event.pointerId === lookPointerId) {
      const dx = event.clientX - lookLastX;
      const dy = event.clientY - lookLastY;
      lookLastX = event.clientX;
      lookLastY = event.clientY;

      if (Math.abs(dx) <= MAX_TOUCH_LOOK_STEP && Math.abs(dy) <= MAX_TOUCH_LOOK_STEP) {
        accumLookDx += dx;
        accumLookDy += dy;
      }
      return true;
    }

    return false;
  }

  function handlePointerUpOrCancel(event) {
    let handled = false;

    if (event.pointerId === ammoPressPointerId) {
      cancelAmmoLongPress();
      handled = true;
    }

    if (event.pointerId === movePointerId) {
      movePointerId = null;
      moveX = 0;
      moveZ = 0;
      stickSprint = false;
      stickBaseEl?.classList.remove('sprint');
      updateStickVisual(false);
      handled = true;
    }

    if (event.pointerId === lookPointerId) {
      lookPointerId = null;
      handled = true;
    }

    lookViaFire.delete(event.pointerId);

    const pressedBtn = pointerToButton.get(event.pointerId);
    if (pressedBtn) {
      pointerToButton.delete(event.pointerId);
      pressedBtn.classList.remove('pressed');
      if (TAP_ACTIONS.includes(pressedBtn.dataset.touchAction) && event.type === 'pointerup') {
        window.dispatchEvent(new CustomEvent('sh-touch-tap', { detail: { action: pressedBtn.dataset.touchAction } }));
      }
      if (pressedBtn.dataset.touchAction === 'weaponNext' && event.pointerId === swapPointerId) {
        clearTimeout(swapTimerId);
        swapTimerId = 0;
        swapPointerId = null;
        if (!swapHeldOpen && event.type === 'pointerup' && onActionPress) onActionPress('weaponNext');
        swapHeldOpen = false;
      }
      handled = true;
    }

    const holdAction = pointerToHoldAction.get(event.pointerId);
    if (holdAction) {
      pointerToHoldAction.delete(event.pointerId);
      const set = holdSets[holdAction];
      set.delete(event.pointerId);
      if (set.size === 0) {
        for (const el of buttonEls[holdAction] || []) el.classList.remove('pressed');
        if (onActionRelease) onActionRelease(holdAction);
      }
      handled = true;
    }

    return handled;
  }

  function clear() {
    cancelAmmoLongPress();
    movePointerId = null;
    moveX = 0;
    moveZ = 0;
    stickSprint = false;
    stickBaseEl?.classList.remove('sprint');
    updateStickVisual(false);

    lookPointerId = null;
    accumLookDx = 0;
    accumLookDy = 0;

    pointerToHoldAction.clear();
    pointerToButton.clear();
    lookViaFire.clear();
    for (const action of HOLD_ACTIONS) {
      holdSets[action].clear();
      for (const el of buttonEls[action] || []) el.classList.remove('pressed');
    }
    for (const el of buttonEls.mute || []) el.classList.remove('pressed');
    for (const action of TOGGLE_ACTIONS) {
      toggles[action] = false;
      for (const el of buttonEls[action] || []) {
        el.classList.remove('toggled');
        el.setAttribute('aria-pressed', 'false');
      }
    }
  }

  function setVisible(nextVisible) {
    const next = Boolean(nextVisible);
    if (visible === next) return;
    visible = next;
    if (root) {
      root.classList.toggle('hidden', !visible);
      root.setAttribute('aria-hidden', visible ? 'false' : 'true');
    }
    if (!visible) {
      clear();
    }
  }

  const _moveOut = { x: 0, z: 0 };
  const _lookOut = { dx: 0, dy: 0 };

  return {
    get visible() {
      return visible;
    },

    get element() {
      return root;
    },

    setVisible,
    setShiftLookDrag(on) {
      shiftLookDrag = Boolean(on);
    },
    setDriving(on) {
      const driving = Boolean(on);
      if (!root || root.classList.contains('driving') === driving) return;
      root.classList.toggle('driving', driving);
      for (const action of TOGGLE_ACTIONS) setToggleState(action, false); // nobody drives crouched
      for (const el of buttonEls.jump || []) {
        el.innerHTML = driving ? 'BRAKE' : ICONS.jump;
        el.setAttribute('aria-label', driving ? 'Handbrake' : 'Jump');
      }
      if (hintEl) hintEl.innerHTML = driving ? 'DRAG TO DRIVE<small>push fully forward to boost</small>' : 'DRAG TO MOVE<small>push fully forward to sprint</small>';
    },
    setUseAvailable(available) {
      for (const el of buttonEls.use || []) el.classList.toggle('available', Boolean(available));
    },
    clear,
    handlePointerDown,
    handlePointerMove,
    handlePointerUpOrCancel,

    getMove() {
      _moveOut.x = moveX;
      _moveOut.z = moveZ;
      return _moveOut;
    },

    consumeLookDelta() {
      _lookOut.dx = accumLookDx;
      _lookOut.dy = accumLookDy;
      accumLookDx = 0;
      accumLookDy = 0;
      return _lookOut;
    },

    isActionHeld(action) {
      if (action === 'sprint') return stickSprint;
      if (holdSets[action]) return holdSets[action].size > 0;
      if (action in toggles) return Boolean(toggles[action]);
      return false;
    },

    dispose() {
      if (typeof window !== 'undefined') window.removeEventListener('sh-mute-changed', onMuteChanged);
      clear();
      if (ownsRoot && root && root.parentNode) {
        root.parentNode.removeChild(root);
      }
    },
  };
}
