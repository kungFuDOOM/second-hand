import { clamp } from './math.js';

// Raw mouse radians per pixel at sensitivity 1.0 (unsmoothed 1:1 look).
const MOUSE_RAD_PER_PX = 0.0022;
// Gamepad right-stick angular speed (rad/s) at full deflection and sensitivity 1.0.
const GAMEPAD_LOOK_SPEED = 2.4;
const STICK_DEADZONE = 0.15;
// Guard only against pathological OS/browser pointer-lock focus spikes.
const MAX_RAW_MOUSE_DELTA = 400;

const ACTIONS = [
  'jump',
  'crouch',
  'sprint',
  'ads',
  'fire',
  'reload',
  'shift',
  'melee',
];

const KEY_TO_ACTION = {
  Space: 'jump',
  ControlLeft: 'crouch',
  ControlRight: 'crouch',
  KeyC: 'crouch',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyR: 'reload',
  KeyQ: 'shift',
  KeyV: 'melee',
};

const MOUSE_TO_ACTION = {
  0: 'fire',
  2: 'ads',
  3: 'shift', // Mouse4 side button
};

// Standard W3C gamepad button mapping.
const PAD_BUTTON_TO_ACTION = {
  0: 'jump',   // A / Cross
  1: 'crouch', // B / Circle
  2: 'reload', // X / Square
  4: 'shift',  // LB / L1
  5: 'melee',  // RB / R1
  6: 'ads',    // LT / L2
  7: 'fire',   // RT / R2
  10: 'sprint', // L3
  11: 'melee',  // R3
};

const MOVE_KEYS = new Set([
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

function applyDeadzone(value, deadzone = STICK_DEADZONE) {
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  const scaled = (abs - deadzone) / (1 - deadzone);
  return Math.sign(value) * clamp(scaled, 0, 1);
}

function createEmptyCommand() {
  return {
    moveX: 0,
    moveZ: 0,
    lookX: 0,
    lookY: 0,
    mouseDx: 0,
    mouseDy: 0,
    jump: false,
    crouch: false,
    sprint: false,
    ads: false,
    fire: false,
    reload: false,
    shift: false,
    melee: false,
    jumpPressed: false,
    crouchPressed: false,
    sprintPressed: false,
    adsPressed: false,
    firePressed: false,
    reloadPressed: false,
    shiftPressed: false,
    meleePressed: false,
    shiftReleased: false,
  };
}

/**
 * Normalizes a partial synthetic command object (used by debug/test simulation)
 * into the full per-frame command structure.
 */
export function normalizeCommand(partial = {}, out = createEmptyCommand()) {
  out.moveX = clamp(Number(partial.moveX) || 0, -1, 1);
  out.moveZ = clamp(Number(partial.moveZ) || 0, -1, 1);
  out.lookX = Number(partial.lookX) || 0;
  out.lookY = Number(partial.lookY) || 0;
  out.mouseDx = Number(partial.mouseDx) || 0;
  out.mouseDy = Number(partial.mouseDy) || 0;

  for (let i = 0; i < ACTIONS.length; i++) {
    const action = ACTIONS[i];
    out[action] = Boolean(partial[action]);
    out[`${action}Pressed`] = Boolean(partial[`${action}Pressed`]);
  }
  out.shiftReleased = Boolean(partial.shiftReleased);
  return out;
}

/**
 * Raw 1:1 mouse/keyboard/gamepad input sampler with pointer lock and
 * latched edge triggers so fast single-frame taps are never dropped.
 */
export function createInput({
  canvas,
  onLockChange = null,
  onLockError = null,
  isTestMode = false,
} = {}) {
  let pointerLocked = false;
  let accumMouseX = 0;
  let accumMouseY = 0;

  const keysDown = new Set();
  const mouseDown = new Set();
  const padHeld = Object.create(null);
  const prevPadHeld = Object.create(null);
  const latchedPress = Object.create(null);
  const latchedRelease = Object.create(null);

  for (const action of ACTIONS) {
    padHeld[action] = false;
    prevPadHeld[action] = false;
    latchedPress[action] = false;
    latchedRelease[action] = false;
  }

  const cmd = createEmptyCommand();

  function clearHeldInputs() {
    keysDown.clear();
    mouseDown.clear();
    accumMouseX = 0;
    accumMouseY = 0;
    for (const action of ACTIONS) {
      padHeld[action] = false;
      prevPadHeld[action] = false;
      latchedPress[action] = false;
      latchedRelease[action] = false;
    }
  }

  function isActionHeldByKey(action) {
    for (const code of keysDown) {
      if (KEY_TO_ACTION[code] === action) return true;
    }
    return false;
  }

  function isActionHeldByMouse(action) {
    for (const btn of mouseDown) {
      if (MOUSE_TO_ACTION[btn] === action) return true;
    }
    return false;
  }

  function onPointerLockChange() {
    pointerLocked = Boolean(canvas && document.pointerLockElement === canvas);
    if (!pointerLocked) {
      clearHeldInputs();
    }
    if (onLockChange) onLockChange(pointerLocked);
  }

  function onPointerLockError() {
    pointerLocked = false;
    clearHeldInputs();
    if (onLockError) onLockError();
  }

  function onMouseMove(event) {
    if (!pointerLocked) return;
    const dx = event.movementX || 0;
    const dy = event.movementY || 0;
    if (Math.abs(dx) > MAX_RAW_MOUSE_DELTA || Math.abs(dy) > MAX_RAW_MOUSE_DELTA) {
      return;
    }
    accumMouseX += dx;
    accumMouseY += dy;
  }

  function onMouseDown(event) {
    if (!pointerLocked) return;
    const action = MOUSE_TO_ACTION[event.button];
    if (!action) return;
    // Prevent browser back navigation on Mouse4 or context menu on RMB.
    if (event.button === 2 || event.button === 3) {
      event.preventDefault();
    }
    if (!mouseDown.has(event.button)) {
      mouseDown.add(event.button);
      latchedPress[action] = true;
    }
  }

  function onMouseUp(event) {
    const action = MOUSE_TO_ACTION[event.button];
    if (mouseDown.has(event.button)) {
      mouseDown.delete(event.button);
      if (action) {
        latchedRelease[action] = true;
      }
    }
  }

  function onContextMenu(event) {
    if (pointerLocked || event.target === canvas) {
      event.preventDefault();
    }
  }

  function onKeyDown(event) {
    if (!pointerLocked && !isTestMode) return;
    const code = event.code;
    const action = KEY_TO_ACTION[code];
    if (action || MOVE_KEYS.has(code)) {
      event.preventDefault();
    }
    if (!keysDown.has(code)) {
      keysDown.add(code);
      if (action && !event.repeat) {
        latchedPress[action] = true;
      }
    }
  }

  function onKeyUp(event) {
    const code = event.code;
    if (keysDown.has(code)) {
      keysDown.delete(code);
      const action = KEY_TO_ACTION[code];
      if (action) {
        latchedRelease[action] = true;
      }
    }
  }

  function onWindowBlur() {
    clearHeldInputs();
  }

  function pollGamepad(dt) {
    let padMoveX = 0;
    let padMoveZ = 0;
    let padLookX = 0;
    let padLookY = 0;

    for (const action of ACTIONS) {
      padHeld[action] = false;
    }

    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      return { padMoveX, padMoveZ, padLookX, padLookY };
    }

    const pads = navigator.getGamepads();
    let activePad = null;
    if (pads) {
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) {
          activePad = pads[i];
          break;
        }
      }
    }

    if (activePad) {
      const axes = activePad.axes || [];
      padMoveX = applyDeadzone(axes[0] || 0);
      padMoveZ = -applyDeadzone(axes[1] || 0); // stick up is -1, forward is +1
      padLookX = applyDeadzone(axes[2] || 0) * GAMEPAD_LOOK_SPEED * dt;
      padLookY = applyDeadzone(axes[3] || 0) * GAMEPAD_LOOK_SPEED * dt;

      const buttons = activePad.buttons || [];
      for (const [indexStr, action] of Object.entries(PAD_BUTTON_TO_ACTION)) {
        const btn = buttons[Number(indexStr)];
        if (btn && (btn.pressed || btn.value > 0.35)) {
          padHeld[action] = true;
        }
      }
    }

    for (const action of ACTIONS) {
      if (padHeld[action] && !prevPadHeld[action]) {
        latchedPress[action] = true;
      } else if (!padHeld[action] && prevPadHeld[action]) {
        latchedRelease[action] = true;
      }
      prevPadHeld[action] = padHeld[action];
    }

    return { padMoveX, padMoveZ, padLookX, padLookY };
  }

  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', onPointerLockError);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);

  return {
    get pointerLocked() {
      return pointerLocked;
    },

    requestLock() {
      if (!canvas || isTestMode) return;
      if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
        try {
          const result = canvas.requestPointerLock();
          if (result && typeof result.catch === 'function') {
            result.catch(() => {});
          }
        } catch {
          // Ignore pointer lock rejection when not triggered by a user gesture.
        }
      }
    },

    exitLock() {
      if (document.pointerLockElement && document.exitPointerLock) {
        document.exitPointerLock();
      }
    },

    /**
     * Trigger gamepad haptics if a connected controller supports dual-rumble.
     */
    rumble(strongMagnitude = 0.25, weakMagnitude = 0.5, durationMs = 60) {
      if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      if (!pads) return;
      for (let i = 0; i < pads.length; i++) {
        const actuator = pads[i]?.vibrationActuator;
        if (actuator && typeof actuator.playEffect === 'function') {
          actuator
            .playEffect('dual-rumble', {
              duration: durationMs,
              strongMagnitude: clamp(strongMagnitude, 0, 1),
              weakMagnitude: clamp(weakMagnitude, 0, 1),
            })
            .catch(() => {});
          break;
        }
      }
    },

    /**
     * Sample current frame input with raw 1:1 mouse deltas and latched edge triggers.
     */
    sample(dt = 1 / 60) {
      const { padMoveX, padMoveZ, padLookX, padLookY } = pollGamepad(dt);

      const keyMoveX =
        (keysDown.has('KeyD') || keysDown.has('ArrowRight') ? 1 : 0) -
        (keysDown.has('KeyA') || keysDown.has('ArrowLeft') ? 1 : 0);
      const keyMoveZ =
        (keysDown.has('KeyW') || keysDown.has('ArrowUp') ? 1 : 0) -
        (keysDown.has('KeyS') || keysDown.has('ArrowDown') ? 1 : 0);

      cmd.moveX = clamp(keyMoveX + padMoveX, -1, 1);
      cmd.moveZ = clamp(keyMoveZ + padMoveZ, -1, 1);

      // Raw 1:1 mouse deltas consumed once per frame (no smoothing).
      cmd.mouseDx = accumMouseX;
      cmd.mouseDy = accumMouseY;
      accumMouseX = 0;
      accumMouseY = 0;

      cmd.lookX = cmd.mouseDx * MOUSE_RAD_PER_PX + padLookX;
      cmd.lookY = cmd.mouseDy * MOUSE_RAD_PER_PX + padLookY;

      for (let i = 0; i < ACTIONS.length; i++) {
        const action = ACTIONS[i];
        cmd[action] =
          isActionHeldByKey(action) ||
          isActionHeldByMouse(action) ||
          padHeld[action];
        cmd[`${action}Pressed`] = latchedPress[action];
        latchedPress[action] = false;
      }

      cmd.shiftReleased = latchedRelease.shift;
      for (let i = 0; i < ACTIONS.length; i++) {
        latchedRelease[ACTIONS[i]] = false;
      }

      return cmd;
    },

    dispose() {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      clearHeldInputs();
    },
  };
}
