/**
 * Touch weapon picker: a grid of what is carried. Closed, it is visibility hidden and takes no pointers.
 */
const STYLE = `
#weapon-picker { position: fixed; inset: 0; z-index: 18; display: flex; align-items: center; justify-content: center;
  background: rgba(4, 6, 8, 0.45); visibility: hidden; pointer-events: none; }
#weapon-picker.open { visibility: visible; pointer-events: auto; }
#weapon-picker .wp-grid { display: grid; grid-template-columns: repeat(4, minmax(48px, 1fr)); gap: 8px;
  width: min(92vw, 420px); padding: 12px; background: rgba(12, 16, 20, 0.92); border: 1px solid rgba(199, 207, 214, 0.28); }
#weapon-picker button { min-width: 48px; min-height: 48px; padding: 6px; border: 1px solid rgba(199, 207, 214, 0.3);
  background: rgba(15, 18, 22, 0.9); color: #e8eef2; font: 12px/1.2 ui-monospace, Menlo, Consolas, monospace;
  text-align: left; touch-action: manipulation; }
#weapon-picker button.active { border-color: #f4b942; color: #f4b942; }
#weapon-picker small { display: block; color: #9ba5b0; margin-top: 4px; }
`;

export function createWeaponPicker({ onPick = null, getWeapon = null } = {}) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'weapon-picker';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = '<div class="wp-grid" role="listbox" aria-label="Carried weapons"></div>';
  document.body.appendChild(root);
  const grid = root.querySelector('.wp-grid');
  let open = false;
  let hoverId = null;
  let holdPointer = null;
  let holdLift = false;

  function close() {
    open = false;
    hoverId = null;
    holdPointer = null;
    holdLift = false;
    root.classList.remove('open');
    root.setAttribute('aria-hidden', 'true');
  }

  function render() {
    const weapon = getWeapon?.();
    const ids = weapon?.unlocked ?? [];
    const rounds = (id) => {
      const mag = weapon?.roundsOf?.(id);
      return mag == null ? '' : String(mag);
    };
    grid.replaceChildren(...ids.slice(0, 12).map((id) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.weapon = id;
      btn.classList.toggle('active', weapon?.active === id);
      btn.innerHTML = `${(weapon?.labelOf?.(id) ?? id).toUpperCase()}<small>${rounds(id)}</small>`;
      return btn;
    }));
  }

  function pickAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const btn = el?.closest?.('#weapon-picker button');
    return btn?.dataset.weapon ?? null;
  }

  function onDown(event) {
    if (!open) return;
    if (holdLift && event.pointerId === holdPointer) return;
    if (!root.contains(event.target) && event.target !== root) return;
    if (event.target === root) {
      close();
      return;
    }
    hoverId = pickAt(event.clientX, event.clientY);
  }
  function onMove(event) {
    if (!open) return;
    if (holdPointer != null && event.pointerId !== holdPointer) return;
    hoverId = pickAt(event.clientX, event.clientY) ?? hoverId;
  }
  function onUp(event) {
    if (!open) return;
    const id = pickAt(event.clientX, event.clientY);
    if (holdLift && event.pointerId === holdPointer) {
      holdLift = false;
      holdPointer = null;
      if (id) {
        onPick?.(id);
        close();
      }
      return;
    }
    if (!root.contains(event.target) && event.target !== root) return;
    if (id) onPick?.(id);
    close();
  }

  root.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  return {
    get open() {
      return open;
    },
    show(pointerId = null) {
      render();
      open = true;
      holdPointer = pointerId;
      holdLift = pointerId != null;
      root.classList.add('open');
      root.setAttribute('aria-hidden', 'false');
    },
    hide: close,
    dispose() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      root.remove();
      style.remove();
    },
  };
}
