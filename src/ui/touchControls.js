import { clamp } from '../core/math.js';

const STICK_RADIUS = 46;
const STICK_DEADZONE = 0.08;
const MAX_TOUCH_LOOK_STEP = 400;
const AMMO_INSPECT_HOLD_MS = 500;
const AMMO_INSPECT_MOVE_TOLERANCE_PX = 20;

const HOLD_ACTIONS = ['fire', 'shift', 'jump', 'reload', 'pause'];
const TOGGLE_ACTIONS = ['ads', 'sprint', 'crouch'];

const BUTTON_SPECS = [
  { action: 'fire', label: 'FIRE', className: 'touch-btn touch-btn-fire', toggle: false },
  { action: 'shift', label: 'SHIFT', className: 'touch-btn touch-btn-shift', toggle: false },
  { action: 'ads', label: 'AIM', className: 'touch-btn touch-btn-aim', toggle: true, alias: 'aim' },
  { action: 'jump', label: 'JUMP', className: 'touch-btn touch-btn-jump', toggle: false },
  { action: 'reload', label: 'RLD', className: 'touch-btn touch-btn-reload', toggle: false },
  {
    action: 'sprint',
    label: 'SPRINT',
    className: 'touch-btn touch-btn-pill touch-btn-sprint',
    toggle: true,
    group: 'stance',
  },
  {
    action: 'crouch',
    label: 'CROUCH',
    className: 'touch-btn touch-btn-pill touch-btn-crouch',
    toggle: true,
    group: 'stance',
  },
  { action: 'pause', label: 'II', className: 'touch-btn touch-btn-pause', toggle: false, ariaLabel: 'Pause' },
];

/**
 * Multi-touch mobile HUD controls:
 * - Left-half floating virtual thumbstick (resting bottom-left)
 * - Right-half direct drag look (zero jump on finger land)
 * - Safe-area aware semi-transparent action buttons with independent pointerId tracking
 */
export function createTouchControls({
  container = document.getElementById('touch-controls'),
  onActionPress = null,
  onActionRelease = null,
} = {}) {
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

  // Build DOM elements inside #touch-controls.
  let stickBaseEl = null;
  let stickKnobEl = null;
  let stanceStackEl = null;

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

    stanceStackEl = document.createElement('div');
    stanceStackEl.id = 'touch-stance-stack';
    stanceStackEl.className = 'touch-stance-stack';
    root.appendChild(stanceStackEl);

    for (const spec of BUTTON_SPECS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = spec.className;
      btn.textContent = spec.label;
      btn.dataset.touchAction = spec.action;
      if (spec.alias) {
        btn.dataset.touchAlias = spec.alias;
      }
      btn.setAttribute('aria-label', spec.ariaLabel || spec.label);
      btn.setAttribute('tabindex', '-1');
      if (spec.group === 'stance') {
        stanceStackEl.appendChild(btn);
      } else {
        root.appendChild(btn);
      }
      buttonEls[spec.action] = btn;
    }
  }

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

    const halfSize = 58;
    const vw = window.innerWidth || 844;
    const vh = window.innerHeight || 390;
    const maxY = Math.max(halfSize + 8, vh - halfSize - 8);
    let minY = halfSize + 8;
    if (stanceStackEl) {
      const stackRect = stanceStackEl.getBoundingClientRect();
      if (stackRect.height > 0) {
        minY = Math.min(maxY, Math.max(minY, stackRect.bottom + halfSize + 10));
      }
    }
    const clampedX = clamp(originX, halfSize + 8, Math.max(halfSize + 8, vw * 0.5 - halfSize));
    const clampedY = clamp(originY, minY, maxY);

    stickBaseEl.classList.add('active');
    stickBaseEl.style.left = `${Math.round(clampedX - halfSize)}px`;
    stickBaseEl.style.top = `${Math.round(clampedY - halfSize)}px`;
    stickBaseEl.style.bottom = 'auto';
    stickKnobEl.style.transform = `translate3d(${knobDx.toFixed(1)}px, ${knobDy.toFixed(1)}px, 0px)`;
  }

  function setToggleState(action, next) {
    const prev = Boolean(toggles[action]);
    if (prev === next) return;
    toggles[action] = next;
    const el = buttonEls[action];
    if (el) {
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
        if (action === 'ads' && next) {
          setToggleState('sprint', false);
        } else if (action === 'sprint' && next) {
          setToggleState('ads', false);
          setToggleState('crouch', false);
        } else if (action === 'crouch' && next) {
          setToggleState('sprint', false);
        }
        return true;
      }

      if (HOLD_ACTIONS.includes(action)) {
        const set = holdSets[action];
        const wasEmpty = set.size === 0;
        set.add(event.pointerId);
        pointerToHoldAction.set(event.pointerId, action);
        btn.classList.add('pressed');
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
      const dx = event.clientX - stickOriginX;
      const dy = event.clientY - stickOriginY;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, STICK_RADIUS);
      const nx = dist > 1e-4 ? dx / dist : 0;
      const ny = dist > 1e-4 ? dy / dist : 0;
      const knobDx = nx * clampedDist;
      const knobDy = ny * clampedDist;

      const norm = clampedDist / STICK_RADIUS;
      if (norm <= STICK_DEADZONE) {
        moveX = 0;
        moveZ = 0;
      } else {
        const scaled = clamp((norm - STICK_DEADZONE) / (1 - STICK_DEADZONE), 0, 1);
        moveX = clamp(nx * scaled, -1, 1);
        moveZ = clamp(-ny * scaled, -1, 1); // dragging up (-Y) moves forward (+Z)
      }

      updateStickVisual(true, stickOriginX, stickOriginY, knobDx, knobDy);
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
      updateStickVisual(false);
      handled = true;
    }

    if (event.pointerId === lookPointerId) {
      lookPointerId = null;
      handled = true;
    }

    const holdAction = pointerToHoldAction.get(event.pointerId);
    if (holdAction) {
      pointerToHoldAction.delete(event.pointerId);
      const set = holdSets[holdAction];
      set.delete(event.pointerId);
      if (set.size === 0) {
        const el = buttonEls[holdAction];
        if (el) el.classList.remove('pressed');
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
    updateStickVisual(false);

    lookPointerId = null;
    accumLookDx = 0;
    accumLookDy = 0;

    pointerToHoldAction.clear();
    for (const action of HOLD_ACTIONS) {
      holdSets[action].clear();
      const el = buttonEls[action];
      if (el) el.classList.remove('pressed');
    }
    for (const action of TOGGLE_ACTIONS) {
      toggles[action] = false;
      const el = buttonEls[action];
      if (el) {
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

  return {
    get visible() {
      return visible;
    },

    get element() {
      return root;
    },

    setVisible,
    clear,
    handlePointerDown,
    handlePointerMove,
    handlePointerUpOrCancel,

    getMove() {
      return { x: moveX, z: moveZ };
    },

    consumeLookDelta() {
      const dx = accumLookDx;
      const dy = accumLookDy;
      accumLookDx = 0;
      accumLookDy = 0;
      return { dx, dy };
    },

    isActionHeld(action) {
      if (holdSets[action]) return holdSets[action].size > 0;
      if (action in toggles) return Boolean(toggles[action]);
      return false;
    },

    dispose() {
      clear();
      if (ownsRoot && root && root.parentNode) {
        root.parentNode.removeChild(root);
      }
    },
  };
}
