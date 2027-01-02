import { clamp, damp } from './math.js';
import {
  GAMEPAD_TUNING,
  shapeStick,
  computeTriggerState,
  stepRimBoost,
  touchLookAccel,
} from './feelMath.js';
import { detectTouchDevice } from './settings.js';
import { createTouchControls } from '../ui/touchControls.js';

export { detectTouchDevice };

// Raw mouse radians per pixel at sensitivity 1.0 (unsmoothed 1:1 look).
const MOUSE_RAD_PER_PX = 0.0022;
// Touch right-half drag radians per pixel at sensitivity 1.0 (matches BVS).
const TOUCH_RAD_PER_PX = 0.0056;
// Gamepad right-stick angular speeds (rad/s) at full deflection and sensitivity 1.0 (matches BVS).
const PAD_YAW_SPEED = GAMEPAD_TUNING.yawSpeed;
const PAD_PITCH_SPEED = GAMEPAD_TUNING.pitchSpeed;
const PAD_BUTTON_THRESHOLD = 0.25;
// Guard only against pathological OS/browser pointer-lock focus spikes (matches BVS 900).
const MAX_RAW_MOUSE_DELTA = 900;

/** What a touch drag is scaled by before the mouse sensitivity is applied, so only its own setting counts. */
export const touchLookGain = ({ sensitivity = 1, touchSensitivity = 1 } = {}) => touchSensitivity / Math.max(0.01, sensitivity);

export const ACTIONS = Object.freeze([
  'jump',
  'crouch',
  'sprint',
  'ads',
  'fire',
  'reload',
  'shift',
  'melee',
  'inspect',
  'pause',
  'weapon1',
  'weapon2',
  'weapon3',
  'weapon4',
  'weapon5',
  'weapon6',
  'weapon7',
  'weapon8',
  'weapon9',
  'weapon10',
  'weapon11',
  'weapon12',
  'weaponNext',
  'weaponPrev',
  'weaponLast',
  'use',
]);

export const KEY_TO_ACTION = {
  Space: 'jump',
  ControlLeft: 'crouch',
  ControlRight: 'crouch',
  KeyC: 'crouch',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyR: 'reload',
  KeyQ: 'shift',
  KeyV: 'melee',
  KeyF: 'inspect',
  KeyE: 'use',
  Digit1: 'weapon1',
  Digit2: 'weapon2',
  Digit3: 'weapon3',
  Digit4: 'weapon4',
  Digit5: 'weapon5',
  Digit6: 'weapon6',
  Digit7: 'weapon7',
  Digit8: 'weapon8',
  Digit9: 'weapon9',
  Digit0: 'weapon10',
  Minus: 'weapon11',
  Equal: 'weapon12',
  KeyX: 'weaponLast', // Q is SHIFT
  Escape: 'pause',
};

const MOUSE_TO_ACTION = {
  0: 'fire',
  2: 'ads',
  3: 'shift', // Mouse4 side button
};

// PointerEvent.buttons bitmask -> standard MouseEvent.button index.
const MOUSE_MASK_ENTRIES = [
  [1, 0], // Primary (LMB)
  [2, 2], // Secondary (RMB)
  [8, 3], // Back (Mouse4)
];

// Standard W3C gamepad button mapping.
const PAD_BUTTON_TO_ACTION = {
  0: 'jump',   // A / Cross
  1: 'melee',  // B / Circle
  2: 'reload', // X / Square
  3: 'shift',  // Y / Triangle
  4: 'weaponNext', // LB / L1
  5: 'crouch', // RB / R1
  6: 'ads',    // LT / L2 (aim)
  7: 'fire',   // RT / R2
  9: 'pause',  // Start / Options
  10: 'sprint',  // L3
  11: 'melee',   // R3
  12: 'use',     // D-pad Up
  13: 'inspect', // D-pad Down
  14: 'weaponPrev', // D-pad Left
  15: 'weaponNext', // D-pad Right
};

// Pre-parsed [buttonIndex, action] tuples to avoid Object.entries() allocation every frame.
const PAD_BUTTON_ENTRIES = Object.freeze(
  Object.entries(PAD_BUTTON_TO_ACTION).map(([indexStr, action]) => Object.freeze([Number(indexStr), action]))
);

// One weapon swap per wheel flick: trackpads and free wheels send long bursts of events.
const WHEEL_COOLDOWN_MS = 220;

const PAD_Y_INSPECT_HOLD_S = 0.4;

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

const DEVICE_PROMPTS = Object.freeze({
  kbm: Object.freeze({
    cta: 'CLICK TO PLAY',
    status: 'Pointer lock required for first-person look',
    controls:
      'WASD Move | Mouse Look | LMB Fire | RMB Aim | Q Shift | R Reload | 1-8 or Wheel Weapon | X Last Weapon | F Inspect | Space Jump | Shift Sprint | C Crouch | V Melee | E Use | Esc Pause',
    shiftPrompt: 'SHIFT: Q',
    hints: Object.freeze({
      move: 'WASD to move, mouse to look',
      shoot: 'Left mouse to fire, right mouse to aim',
      reload: 'Press R to reload',
      cover: 'Hold C to crouch behind cover',
      shift: 'Press Q to SHIFT',
      use: 'Press E',
    }),
  }),
  gamepad: Object.freeze({
    cta: 'PRESS ANY BUTTON TO PLAY',
    status: 'Controller active',
    controls:
      'L-Stick Move | R-Stick Look | RT Fire | LT Aim | Y Shift | X Reload | LB or D-Pad Left/Right Swap Gun | D-Pad Down / Hold Y Inspect | D-Pad Up Use | A Jump | L3 Sprint | R3 / B Melee | Start Pause',
    shiftPrompt: 'SHIFT: Y',
    hints: Object.freeze({
      move: 'Left stick to move, right stick to look',
      shoot: 'RT to fire, LT to aim',
      reload: 'Press X to reload',
      cover: 'Hold RB to crouch behind cover',
      shift: 'Press Y to SHIFT',
      use: 'D-pad up',
    }),
  }),
  touch: Object.freeze({
    cta: 'TAP TO PLAY',
    status: 'Touch controls ready',
    controls:
      'Left Stick Move | Drag Right to Look | On-screen Fire, Aim, Shift, Reload, Swap, Jump, Sprint | Hold Ammo Inspect',
    shiftPrompt: 'SHIFT: TOUCH BUTTON',
    hints: Object.freeze({
      move: 'Left thumb moves, drag right to look',
      shoot: 'Hold FIRE to shoot',
      reload: 'Tap RELOAD',
      cover: 'Tap CROUCH behind cover',
      shift: 'Tap SHIFT',
      use: 'Tap USE',
    }),
  }),
});

/**
 * Returns device-appropriate UI prompts and control hints.
 */
export function getControlPrompts(device = 'kbm') {
  return DEVICE_PROMPTS[device] || DEVICE_PROMPTS.kbm;
}

function createEmptyCommand() {
  return {
    moveX: 0,
    moveZ: 0,
    lookX: 0,
    lookY: 0,
    padX: 0,
    padY: 0,
    touchLook: false, // lookX/lookY came from a thumb
    mouseDx: 0,
    mouseDy: 0,
    jump: false,
    crouch: false,
    sprint: false,
    sprintToggle: false,
    ads: false,
    aim: false,
    fire: false,
    reload: false,
    shift: false,
    melee: false,
    inspect: false,
    pause: false,
    jumpPressed: false,
    crouchPressed: false,
    sprintPressed: false,
    adsPressed: false,
    aimPressed: false,
    firePressed: false,
    reloadPressed: false,
    shiftPressed: false,
    meleePressed: false,
    inspectPressed: false,
    pausePressed: false,
    shiftReleased: false,
    interrupt: false, // any key, button or touch went down this frame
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
  out.padX = Number(partial.padX) || 0;
  out.padY = Number(partial.padY) || 0;
  out.touchLook = Boolean(partial.touchLook);
  out.mouseDx = Number(partial.mouseDx) || 0;
  out.mouseDy = Number(partial.mouseDy) || 0;

  for (let i = 0; i < ACTIONS.length; i++) {
    const action = ACTIONS[i];
    out[action] = Boolean(partial[action]);
    out[`${action}Pressed`] = Boolean(partial[`${action}Pressed`]);
  }
  out.sprintToggle = Boolean(partial.sprintToggle);
  if (partial.aim !== undefined && partial.ads === undefined) {
    out.ads = Boolean(partial.aim);
  }
  if (partial.aimPressed !== undefined && partial.adsPressed === undefined) {
    out.adsPressed = Boolean(partial.aimPressed);
  }
  out.aim = out.ads;
  out.aimPressed = out.adsPressed;
  out.shiftReleased = Boolean(partial.shiftReleased);
  out.interrupt = Boolean(partial.interrupt);
  return out;
}

/**
 * Unified input layer feeding one action map from keyboard/mouse, standard
 * Gamepad API controllers, and multi-touch mobile controls. Tracks the last
 * used device ('kbm' | 'gamepad' | 'touch'); last used always wins.
 */
export function createInput({
  canvas,
  touchContainer = document.getElementById('touch-controls'),
  settings = null,
  onLockChange = null,
  onLockError = null,
  onDeviceChange = null,
  onGamepadStart = null,
  isTestMode = false,
  onWeaponPicker = null,
} = {}) {
  let shiftHoldMode = false;
  const isTouchDevice = detectTouchDevice();
  let touchSpeed = 0; // of a look drag, px/s
  let activeDevice = isTouchDevice ? 'touch' : 'kbm';
  let gameplayActive = Boolean(isTestMode);
  let pointerLocked = false;
  let hasUserGesture = false;
  let denyRumbleTimerId = 0;
  let accumMouseX = 0;
  let accumMouseY = 0;
  let lastTouchEventTime = -Infinity;
  let lastWheelTime = -Infinity;
  let padYHoldTimer = 0;
  let padYInspectFired = false;
  let latchedInterrupt = false;

  // Single-poll cached gamepad state (zero duplicate navigator.getGamepads() calls per frame).
  let activePadIndex = null;
  let cachedActivePad = null;
  let padRimBoost = 0;
  let padTriggerLtDown = false;
  let padTriggerRtDown = false;
  let padSprintToggleLatched = false;
  const _leftStick = { x: 0, y: 0 };
  const _rightStick = { x: 0, y: 0 };
  const _padResult = {
    padMoveX: 0,
    padMoveZ: 0,
    padLookX: 0,
    padLookY: 0,
    anyButtonPressedEdge: false,
    startedFromOverlay: false,
  };

  const keysDown = new Set();
  const mouseDown = new Set();
  const padHeld = Object.create(null);
  const prevPadHeld = Object.create(null);
  const prevRawPadButtons = [];
  const latchedPress = Object.create(null);
  const latchedRelease = Object.create(null);
  const actionCounts = Object.create(null);

  for (const action of ACTIONS) {
    padHeld[action] = false;
    prevPadHeld[action] = false;
    latchedPress[action] = false;
    latchedRelease[action] = false;
    actionCounts[action] = 0;
  }

  const cmd = createEmptyCommand();

  const touchControls = createTouchControls({
    container: touchContainer,
    onActionPress(action) {
      if (action in latchedPress) {
        latchedPress[action] = true;
      }
    },
    onActionRelease(action) {
      if (action in latchedRelease) {
        latchedRelease[action] = true;
      }
    },
    onWeaponPicker(pointerId) {
      onWeaponPicker?.(pointerId);
    },
  });

  function syncTouchUIVisibility() {
    touchControls.setVisible(gameplayActive && activeDevice === 'touch');
  }

  syncTouchUIVisibility();

  function setActiveDevice(nextDevice) {
    if (nextDevice !== 'kbm' && nextDevice !== 'gamepad' && nextDevice !== 'touch') {
      return activeDevice;
    }
    if (activeDevice === nextDevice) return activeDevice;
    activeDevice = nextDevice;
    syncTouchUIVisibility();
    if (onDeviceChange) {
      onDeviceChange(activeDevice);
    }
    return activeDevice;
  }

  function clearHeldInputs({ clearTouch = true } = {}) {
    keysDown.clear();
    mouseDown.clear();
    accumMouseX = 0;
    accumMouseY = 0;
    padYHoldTimer = 0;
    padYInspectFired = false;
    padRimBoost = 0;
    padSprintToggleLatched = false;
    latchedInterrupt = false;
    for (let i = 0; i < ACTIONS.length; i++) {
      const action = ACTIONS[i];
      padHeld[action] = false;
      prevPadHeld[action] = false;
      latchedPress[action] = false;
      latchedRelease[action] = false;
    }
    if (clearTouch) {
      touchControls.clear();
    }
  }

  function clearCmd(target = cmd) {
    target.moveX = 0;
    target.moveZ = 0;
    target.lookX = 0;
    target.lookY = 0;
    target.padX = 0;
    target.padY = 0;
    target.touchLook = false;
    target.mouseDx = 0;
    target.mouseDy = 0;
    for (let i = 0; i < ACTIONS.length; i++) {
      const action = ACTIONS[i];
      target[action] = false;
      target[`${action}Pressed`] = false;
    }
    target.sprintToggle = false;
    target.aim = false;
    target.aimPressed = false;
    target.shiftReleased = false;
    target.interrupt = false;
    return target;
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

  function syncMouseButtonsFromMask(buttonsMask) {
    if (typeof buttonsMask !== 'number') return;
    for (let i = 0; i < MOUSE_MASK_ENTRIES.length; i++) {
      const [bit, btnIndex] = MOUSE_MASK_ENTRIES[i];
      const action = MOUSE_TO_ACTION[btnIndex];
      const isDown = (buttonsMask & bit) !== 0;
      const wasDown = mouseDown.has(btnIndex);
      if (isDown && !wasDown) {
        mouseDown.add(btnIndex);
        latchedInterrupt = true;
        if (action) latchedPress[action] = true;
      } else if (!isDown && wasDown) {
        mouseDown.delete(btnIndex);
        if (action) latchedRelease[action] = true;
      }
    }
  }

  function isOverlayTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(target.closest('#play-overlay, #loading-screen, #settings-panel, #settings-toggle, #cine, #end-card'));
  }

  function onPointerLockChange() {
    pointerLocked = Boolean(canvas && document.pointerLockElement === canvas);
    if (!pointerLocked) {
      clearHeldInputs({ clearTouch: activeDevice !== 'touch' });
    } else {
      // Clear any residual button/delta state from the play-overlay click so the
      // very next mouse-down fires cleanly after pointer lock engages.
      mouseDown.clear();
      accumMouseX = 0;
      accumMouseY = 0;
    }
    if (onLockChange) onLockChange(pointerLocked);
  }

  function onPointerLockError() {
    pointerLocked = false;
    if (onLockError) onLockError();
  }

  function onPointerDown(event) {
    hasUserGesture = true;
    if (event.pointerType === 'touch') {
      lastTouchEventTime = performance.now();
      setActiveDevice('touch');
      if (!gameplayActive || isOverlayTarget(event.target)) return;
      latchedInterrupt = true;
      touchControls.handlePointerDown(event);
      return;
    }

    // Mouse / pen input via shared Pointer Events.
    if (performance.now() - lastTouchEventTime > 400 || pointerLocked) {
      setActiveDevice('kbm');
    }

    const canUseMouse = pointerLocked || (isTestMode && gameplayActive);
    if (!canUseMouse || isOverlayTarget(event.target)) return;
    latchedInterrupt = true;

    if (event.button === 2 || event.button === 3) {
      event.preventDefault();
    }

    if (typeof event.buttons === 'number' && event.buttons !== 0) {
      syncMouseButtonsFromMask(event.buttons);
    } else {
      const action = MOUSE_TO_ACTION[event.button];
      if (action && !mouseDown.has(event.button)) {
        mouseDown.add(event.button);
        latchedPress[action] = true;
      }
    }
  }

  function onPointerMove(event) {
    if (event.pointerType === 'touch') {
      lastTouchEventTime = performance.now();
      if (!gameplayActive) return;
      touchControls.handlePointerMove(event);
      return;
    }

    const dx = event.movementX || 0;
    const dy = event.movementY || 0;

    if (
      (pointerLocked || Math.hypot(dx, dy) >= 2) &&
      (performance.now() - lastTouchEventTime > 400 || pointerLocked)
    ) {
      setActiveDevice('kbm');
    }

    if (!pointerLocked) return;

    // Handle chorded mouse button presses/releases (e.g. holding RMB then pressing LMB).
    if (typeof event.buttons === 'number') {
      syncMouseButtonsFromMask(event.buttons);
    }

    if (Math.abs(dx) > MAX_RAW_MOUSE_DELTA || Math.abs(dy) > MAX_RAW_MOUSE_DELTA) {
      return;
    }
    accumMouseX += dx;
    accumMouseY += dy;
  }

  function onPointerUpOrCancel(event) {
    if (event.pointerType === 'touch') {
      lastTouchEventTime = performance.now();
      touchControls.handlePointerUpOrCancel(event);
      return;
    }

    if (typeof event.buttons === 'number') {
      syncMouseButtonsFromMask(event.buttons);
    }
    const action = MOUSE_TO_ACTION[event.button];
    if (mouseDown.has(event.button)) {
      mouseDown.delete(event.button);
      if (action) {
        latchedRelease[action] = true;
      }
    }
  }

  function onContextMenu(event) {
    if (pointerLocked || event.target === canvas || activeDevice === 'touch') {
      event.preventDefault();
    }
  }

  function onKeyDown(event) {
    hasUserGesture = true;
    setActiveDevice('kbm');
    if (!gameplayActive && !pointerLocked && !isTestMode) return;
    const code = event.code;
    const action = KEY_TO_ACTION[code];
    if (action || MOVE_KEYS.has(code)) {
      event.preventDefault();
    }
    keysDown.add(code);
    if (!event.repeat) latchedInterrupt = true;
    // Latch on every real (non auto-repeat) press, even if a stale held entry survived a lost
    // keyup (alt-tab, OS shortcuts), so a jump press can never be silently swallowed.
    if (action && !event.repeat) {
      latchedPress[action] = true;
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

  function onWheel(event) {
    if (!gameplayActive || (!pointerLocked && !isTestMode) || isOverlayTarget(event.target)) return;
    if (!event.deltaY) return;
    setActiveDevice('kbm');
    latchedInterrupt = true;
    const now = performance.now();
    if (now - lastWheelTime < WHEEL_COOLDOWN_MS) return;
    lastWheelTime = now;
    latchedPress[event.deltaY > 0 ? 'weaponNext' : 'weaponPrev'] = true;
  }

  function onWindowBlur() {
    clearHeldInputs();
  }

  function preventBrowserGesture(event) {
    event.preventDefault();
  }

  function onTouchStartGesture() {
    hasUserGesture = true;
  }

  function onTouchMoveGuard(event) {
    if (gameplayActive || event.target === canvas) {
      event.preventDefault();
    }
  }

  function pollGamepad(dt) {
    _padResult.padMoveX = 0;
    _padResult.padMoveZ = 0;
    _padResult.padLookX = 0;
    _padResult.padLookY = 0;
    _padResult.anyButtonPressedEdge = false;
    _padResult.startedFromOverlay = false;

    let anyActivity = false;

    for (let i = 0; i < ACTIONS.length; i++) {
      padHeld[ACTIONS[i]] = false;
    }

    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      cachedActivePad = null;
      activePadIndex = null;
      padRimBoost = 0;
      return _padResult;
    }

    // Single navigator.getGamepads() poll per frame; sticky to the active controller index.
    const pads = navigator.getGamepads();
    let activePad = null;
    if (pads) {
      let firstConnected = null;
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (!p || p.connected === false) continue;
        if (p.index === activePadIndex) {
          activePad = p;
          break;
        }
        if (!firstConnected) firstConnected = p;
      }
      if (!activePad) activePad = firstConnected;
    }
    cachedActivePad = activePad;

    if (activePad) {
      activePadIndex = activePad.index;
      const axes = activePad.axes || [];
      const rawMoveX = axes[0] || 0;
      const rawMoveY = axes[1] || 0;
      const rawLookX = axes[2] || 0;
      const rawLookY = axes[3] || 0;

      // Left stick: BVS radial deadzone 0.16, curve 1.15.
      shapeStick(rawMoveX, rawMoveY, GAMEPAD_TUNING.moveDeadzone, GAMEPAD_TUNING.moveCurve, _leftStick);
      _padResult.padMoveX = _leftStick.x;
      _padResult.padMoveZ = -_leftStick.y; // stick up is -1, forward is +1

      // Right stick: BVS radial deadzone 0.13, curve 1.9, separate yaw/pitch speeds + rim boost.
      shapeStick(rawLookX, rawLookY, GAMEPAD_TUNING.lookDeadzone, GAMEPAD_TUNING.lookCurve, _rightStick);
      padRimBoost = stepRimBoost(padRimBoost, _rightStick.x, dt);
      const boostMul = 1 + padRimBoost * GAMEPAD_TUNING.rimBoostMax;
      _padResult.padLookX = _rightStick.x * PAD_YAW_SPEED * boostMul * dt;
      _padResult.padLookY = _rightStick.y * PAD_PITCH_SPEED * dt;

      if (
        _leftStick.x !== 0 ||
        _leftStick.y !== 0 ||
        _rightStick.x !== 0 ||
        _rightStick.y !== 0
      ) {
        anyActivity = true;
      }

      const buttons = activePad.buttons || [];
      // Analog trigger hysteresis (LT=6, RT=7) so Bluetooth controllers never stutter around 0.5.
      const ltBtn = buttons[6];
      const rtBtn = buttons[7];
      const ltVal = Math.max(
        ltBtn ? (typeof ltBtn === 'number' ? ltBtn : ltBtn.value || (ltBtn.pressed ? 1 : 0)) : 0,
        axes.length > 4 ? axes[4] || 0 : 0
      );
      const rtVal = Math.max(
        rtBtn ? (typeof rtBtn === 'number' ? rtBtn : rtBtn.value || (rtBtn.pressed ? 1 : 0)) : 0,
        axes.length > 5 ? axes[5] || 0 : 0
      );
      padTriggerLtDown = computeTriggerState(ltVal, padTriggerLtDown);
      padTriggerRtDown = computeTriggerState(rtVal, padTriggerRtDown);

      for (let i = 0; i < buttons.length; i++) {
        const btn = buttons[i];
        let pressed;
        if (i === 6) {
          pressed = padTriggerLtDown;
        } else if (i === 7) {
          pressed = padTriggerRtDown;
        } else {
          const val = typeof btn === 'number' ? btn : btn?.value || 0;
          pressed = Boolean(btn && (btn.pressed || val > PAD_BUTTON_THRESHOLD));
        }
        if (pressed) {
          anyActivity = true;
          if (!prevRawPadButtons[i]) {
            // The d-pad picks a mission on the title, so it does not start the game.
            if (i < 12 || i > 15) _padResult.anyButtonPressedEdge = true;
            latchedInterrupt = true;
          }
        }
        prevRawPadButtons[i] = pressed;
      }
      if (prevRawPadButtons.length > buttons.length) {
        prevRawPadButtons.length = buttons.length;
      }

      for (let i = 0; i < PAD_BUTTON_ENTRIES.length; i++) {
        const index = PAD_BUTTON_ENTRIES[i][0];
        const action = PAD_BUTTON_ENTRIES[i][1];
        if (index === 6) {
          if (padTriggerLtDown) padHeld[action] = true;
        } else if (index === 7) {
          if (padTriggerRtDown) padHeld[action] = true;
        } else {
          const btn = buttons[index];
          const val = typeof btn === 'number' ? btn : btn?.value || 0;
          if (btn && (btn.pressed || val > PAD_BUTTON_THRESHOLD)) {
            if (shiftHoldMode && index === 4) padHeld.shift = true;
            else padHeld[action] = true;
          }
        }
      }

      if (padTriggerRtDown || padTriggerLtDown) {
        anyActivity = true;
      }

      // Gamepad hold Y (button 3) for 0.4 s triggers weapon inspect (tap still shifts immediately).
      const yBtn = buttons[3];
      const yDown = Boolean(yBtn && (yBtn.pressed || yBtn.value > PAD_BUTTON_THRESHOLD));
      if (yDown && (gameplayActive || isTestMode) && !shiftHoldMode) {
        padYHoldTimer += Math.max(0, dt);
        if (!padYInspectFired && padYHoldTimer >= PAD_Y_INSPECT_HOLD_S) {
          padYInspectFired = true;
          latchedPress.inspect = true;
        }
      } else {
        padYHoldTimer = 0;
        padYInspectFired = false;
      }
    } else {
      activePadIndex = null;
      prevRawPadButtons.length = 0;
      padYHoldTimer = 0;
      padYInspectFired = false;
      padRimBoost = 0;
      padTriggerLtDown = false;
      padTriggerRtDown = false;
    }

    if (anyActivity) {
      if (_padResult.anyButtonPressedEdge) hasUserGesture = true;
      setActiveDevice('gamepad');
    }

    // If the play overlay is active, any gamepad button starts the game cleanly
    // without leaking that button press into gameplay actions on the same frame.
    if (!gameplayActive && !isTestMode && _padResult.anyButtonPressedEdge) {
      padYHoldTimer = 0;
      padYInspectFired = false;
      padSprintToggleLatched = false;
      for (let i = 0; i < ACTIONS.length; i++) {
        const action = ACTIONS[i];
        prevPadHeld[action] = padHeld[action];
        latchedPress[action] = false;
        latchedRelease[action] = false;
      }
      if (onGamepadStart) {
        onGamepadStart();
      }
      _padResult.padMoveX = 0;
      _padResult.padMoveZ = 0;
      _padResult.padLookX = 0;
      _padResult.padLookY = 0;
      _padResult.startedFromOverlay = true;
      return _padResult;
    }

    // Rising edge of L3 toggles sprint on controller (BVS feel) without breaking keyboard Shift hold.
    if (padHeld.sprint && !prevPadHeld.sprint) {
      padSprintToggleLatched = true;
    }

    for (let i = 0; i < ACTIONS.length; i++) {
      const action = ACTIONS[i];
      if (padHeld[action] && !prevPadHeld[action]) {
        latchedPress[action] = true;
      } else if (!padHeld[action] && prevPadHeld[action]) {
        latchedRelease[action] = true;
      }
      prevPadHeld[action] = padHeld[action];
    }

    return _padResult;
  }

  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', onPointerLockError);
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUpOrCancel);
  window.addEventListener('pointercancel', onPointerUpOrCancel);
  window.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearHeldInputs();
  });
  window.addEventListener('gesturestart', preventBrowserGesture, { passive: false });
  window.addEventListener('gesturechange', preventBrowserGesture, { passive: false });
  window.addEventListener('gestureend', preventBrowserGesture, { passive: false });
  window.addEventListener('touchstart', onTouchStartGesture, { passive: true });
  document.addEventListener('touchmove', onTouchMoveGuard, { passive: false });
  if (canvas) {
    canvas.addEventListener('dblclick', preventBrowserGesture);
  }

  return {
    get pointerLocked() {
      return pointerLocked;
    },

    get activeDevice() {
      return activeDevice;
    },

    get isTouchDevice() {
      return isTouchDevice;
    },

    /** At the wheel the phone's buttons change to the driving set: FIRE, SHIFT, USE and BRAKE. */
    setDriving(on) {
      touchControls.setDriving(on);
    },

    /** Shows the touch USE button while something in reach can be used. */
    setUseAvailable(available) {
      touchControls.setUseAvailable(available);
    },
    get touchUIVisible() {
      return touchControls.visible;
    },

    get gameplayActive() {
      return gameplayActive;
    },

    setActiveDevice,

    /** Drops every held key, button, latched press and touch stick (used when a cutscene hands control back). */
    flush() {
      clearHeldInputs();
    },

    setGameplayActive(active) {
      const next = Boolean(active);
      if (gameplayActive === next) {
        syncTouchUIVisibility();
        return gameplayActive;
      }
      gameplayActive = next;
      if (!gameplayActive) {
        clearHeldInputs();
      }
      syncTouchUIVisibility();
      return gameplayActive;
    },

    setShiftHoldMode(on) {
      shiftHoldMode = Boolean(on);
      touchControls.setShiftLookDrag?.(shiftHoldMode);
    },
    setWeaponPickerHandler(fn) {
      onWeaponPicker = fn;
    },
    triggerAction(action) {
      if (action in latchedPress) {
        latchedPress[action] = true;
        return true;
      }
      return false;
    },

    getPrompts() {
      return getControlPrompts(activeDevice);
    },

    requestLock() {
      if (!canvas || isTestMode || activeDevice === 'touch') return;
      if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
        const plain = () => {
          try {
            const res = canvas.requestPointerLock();
            if (res && typeof res.catch === 'function') res.catch(() => {});
          } catch {
            // Ignore pointer lock rejection when unsupported or denied.
          }
        };
        try {
          const result = canvas.requestPointerLock({ unadjustedMovement: true });
          if (result && typeof result.catch === 'function') {
            result.catch((err) => {
              if (err?.name === 'NotSupportedError') plain();
            });
          }
        } catch {
          plain();
        }
      }
    },

    exitLock() {
      if (document.pointerLockElement && document.exitPointerLock) {
        document.exitPointerLock();
      }
    },

    /**
     * Reads cached gamepad button state from the single per-frame poll (zero extra getGamepads() calls).
     */
    isPadButtonDown(buttonIndices) {
      if (!cachedActivePad || !Array.isArray(buttonIndices)) return false;
      for (let i = 0; i < buttonIndices.length; i++) {
        if (prevRawPadButtons[buttonIndices[i]]) return true;
      }
      return false;
    },

    /**
     * Trigger phone vibration via navigator.vibrate (guarded for missing API,
     * requires a prior user gesture, and honors the Haptics setting).
     */
    vibrate(pattern) {
      if (settings && !settings.state.haptics) return false;
      if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
        return false;
      }
      const gestureOk = hasUserGesture || Boolean(navigator.userActivation?.hasBeenActive);
      if (!gestureOk) return false;
      try {
        navigator.vibrate(pattern);
        return true;
      } catch {
        return false;
      }
    },

    /**
     * Trigger gamepad haptics using the cached active gamepad from this frame's poll
     * (never calls navigator.getGamepads() again mid-frame).
     */
    rumble(strongMagnitude = 0.25, weakMagnitude = 0.5, durationMs = 60) {
      if (settings && !settings.state.haptics) return false;
      // Fall back to one fresh poll when no frame has cached a pad yet (e.g. a shift fired from a script).
      let pad = cachedActivePad;
      if (!pad && typeof navigator !== 'undefined' && navigator.getGamepads) {
        const pads = navigator.getGamepads() || [];
        for (let i = 0; i < pads.length; i++) {
          if (pads[i] && pads[i].connected !== false) {
            pad = pads[i];
            break;
          }
        }
      }
      const actuator = pad?.vibrationActuator;
      if (!actuator || typeof actuator.playEffect !== 'function') return false;
      try {
        const res = actuator.playEffect('dual-rumble', {
          duration: durationMs,
          strongMagnitude: clamp(strongMagnitude, 0, 1),
          weakMagnitude: clamp(weakMagnitude, 0, 1),
        });
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
        return true;
      } catch {
        return false;
      }
    },

    /**
     * Shift haptics (U13): phone vibration [18, 30, 40] + gamepad dual-rumble
     * (duration 140 ms, strong 0.7, weak 0.4).
     */
    triggerShiftHaptics() {
      if (denyRumbleTimerId) {
        clearTimeout(denyRumbleTimerId);
        denyRumbleTimerId = 0;
      }
      this.vibrate([18, 30, 40]);
      this.rumble(0.7, 0.4, 140);
    },

    /**
     * Denial haptics (U13): phone vibration [10, 20, 10, 20, 10] + short weak
     * double-pulse gamepad rumble.
     */
    triggerDenyHaptics() {
      if (denyRumbleTimerId) {
        clearTimeout(denyRumbleTimerId);
        denyRumbleTimerId = 0;
      }
      this.vibrate([10, 20, 10, 20, 10]);
      this.rumble(0.25, 0.35, 45);
      denyRumbleTimerId = window.setTimeout(() => {
        denyRumbleTimerId = 0;
        this.rumble(0.25, 0.35, 45);
      }, 75);
    },

    /**
     * Sample current frame input across keyboard/mouse, gamepad, and touch into
     * one unified command object with latched edge triggers.
     */
    sample(dt = 1 / 60) {
      const pad = pollGamepad(dt);

      if ((!gameplayActive && !isTestMode) || pad.startedFromOverlay) {
        accumMouseX = 0;
        accumMouseY = 0;
        touchControls.consumeLookDelta();
        latchedInterrupt = false;
        for (let i = 0; i < ACTIONS.length; i++) {
          latchedPress[ACTIONS[i]] = false;
          latchedRelease[ACTIONS[i]] = false;
        }
        return clearCmd(cmd);
      }

      const keyMoveX =
        (keysDown.has('KeyD') || keysDown.has('ArrowRight') ? 1 : 0) -
        (keysDown.has('KeyA') || keysDown.has('ArrowLeft') ? 1 : 0);
      const keyMoveZ =
        (keysDown.has('KeyW') || keysDown.has('ArrowUp') ? 1 : 0) -
        (keysDown.has('KeyS') || keysDown.has('ArrowDown') ? 1 : 0);

      const touchMove = touchControls.getMove();
      const touchLook = touchControls.consumeLookDelta();

      cmd.moveX = clamp(keyMoveX + pad.padMoveX + touchMove.x, -1, 1);
      cmd.moveZ = clamp(keyMoveZ + pad.padMoveZ + touchMove.z, -1, 1);

      // Raw 1:1 mouse/touch deltas in lookX/lookY; gamepad right stick in padX/padY
      // so player.js can apply BVS stick aim-friction and stick-specific ADS damping.
      cmd.mouseDx = accumMouseX;
      cmd.mouseDy = accumMouseY;
      accumMouseX = 0;
      accumMouseY = 0;

      // player.js scales the whole look by the mouse sensitivity, so touch swaps that for its own here.
      // Finger speed is smoothed over a few frames: touch events do not come in step with the display.
      const moved = Math.hypot(touchLook.dx, touchLook.dy);
      touchSpeed = damp(touchSpeed, moved / Math.max(dt, 1 / 240), 24, dt);
      cmd.touchLook = moved > 0;
      const touchRad = TOUCH_RAD_PER_PX * touchLookGain(settings?.state) * touchLookAccel(touchSpeed);
      cmd.lookX = cmd.mouseDx * MOUSE_RAD_PER_PX + touchLook.dx * touchRad;
      cmd.lookY = cmd.mouseDy * MOUSE_RAD_PER_PX + touchLook.dy * touchRad;
      cmd.padX = pad.padLookX;
      cmd.padY = pad.padLookY;

      for (let i = 0; i < ACTIONS.length; i++) {
        const action = ACTIONS[i];
        cmd[action] =
          isActionHeldByKey(action) ||
          isActionHeldByMouse(action) ||
          padHeld[action] ||
          touchControls.isActionHeld(action);
        cmd[`${action}Pressed`] = latchedPress[action];
        if (latchedPress[action]) {
          actionCounts[action] += 1;
        }
        latchedPress[action] = false;
      }

      cmd.sprintToggle = padSprintToggleLatched;
      padSprintToggleLatched = false;
      cmd.aim = cmd.ads;
      cmd.aimPressed = cmd.adsPressed;
      cmd.shiftReleased = latchedRelease.shift;
      cmd.interrupt = latchedInterrupt;
      latchedInterrupt = false;

      for (let i = 0; i < ACTIONS.length; i++) {
        latchedRelease[ACTIONS[i]] = false;
      }

      return cmd;
    },

    getState() {
      return {
        activeDevice,
        isTouchDevice,
        touchUIVisible: touchControls.visible,
        gameplayActive,
        pointerLocked,
        actions: {
          moveX: Number(cmd.moveX.toFixed(4)),
          moveZ: Number(cmd.moveZ.toFixed(4)),
          lookX: Number((cmd.lookX + cmd.padX).toFixed(5)),
          lookY: Number((cmd.lookY + cmd.padY).toFixed(5)),
          padX: Number(cmd.padX.toFixed(5)),
          padY: Number(cmd.padY.toFixed(5)),
          fire: cmd.fire,
          aim: cmd.ads,
          ads: cmd.ads,
          reload: cmd.reload,
          shift: cmd.shift,
          jump: cmd.jump,
          sprint: cmd.sprint,
          crouch: cmd.crouch,
          melee: cmd.melee,
          inspect: cmd.inspect,
          pause: cmd.pause,
          firePressed: cmd.firePressed,
          aimPressed: cmd.adsPressed,
          adsPressed: cmd.adsPressed,
          reloadPressed: cmd.reloadPressed,
          shiftPressed: cmd.shiftPressed,
          jumpPressed: cmd.jumpPressed,
          sprintPressed: cmd.sprintPressed,
          crouchPressed: cmd.crouchPressed,
          meleePressed: cmd.meleePressed,
          inspectPressed: cmd.inspectPressed,
          pausePressed: cmd.pausePressed,
          usePressed: cmd.usePressed,
        },
        counts: {
          ...actionCounts,
          aim: actionCounts.ads,
        },
        prompts: getControlPrompts(activeDevice),
      };
    },

    dispose() {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUpOrCancel);
      window.removeEventListener('pointercancel', onPointerUpOrCancel);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('gesturestart', preventBrowserGesture);
      window.removeEventListener('gesturechange', preventBrowserGesture);
      window.removeEventListener('gestureend', preventBrowserGesture);
      window.removeEventListener('touchstart', onTouchStartGesture);
      document.removeEventListener('touchmove', onTouchMoveGuard);
      if (denyRumbleTimerId) {
        clearTimeout(denyRumbleTimerId);
        denyRumbleTimerId = 0;
      }
      if (canvas) {
        canvas.removeEventListener('dblclick', preventBrowserGesture);
      }
      touchControls.dispose();
      clearHeldInputs();
    },
  };
}
