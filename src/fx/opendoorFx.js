/**
 * What level 10 shows on the glass: the red edge while the path slips. One plain element over the canvas. Hidden it is
 * `visibility: hidden`, and it never takes a touch. Dust and sparks come from fx/transitFx.js, the shared pool of particles.
 */
const STYLE = `
#l10-slip { position: fixed; inset: 0; pointer-events: none; visibility: hidden; opacity: 0; z-index: 5;
  background: radial-gradient(ellipse at center, transparent 46%, rgba(190, 26, 10, 0.5) 100%); }
#l10-slip.on { visibility: visible; }
`;

export function createOpendoorFx({ container = document.body, settings = null }) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  const edge = document.createElement('div');
  edge.id = 'l10-slip';
  container.append(edge);
  let on = false;
  let k = 0;
  let t = 0;
  return {
    setSlip(next) {
      on = Boolean(next);
    },
    tick(dt) {
      if (!on && k === 0) return;
      t += dt;
      k = on ? Math.min(1, k + dt * 6) : Math.max(0, k - dt * 4);
      edge.classList.toggle('on', k > 0);
      // Reduced flash: it comes up once and stays, it does not beat.
      const beat = settings?.state?.reducedFlash ? 0.55 : 0.7 + 0.3 * Math.sin(t * 13);
      edge.style.opacity = (k * beat).toFixed(2);
    },
    clear() {
      on = false;
      k = 0;
      edge.classList.remove('on');
      edge.style.opacity = '0';
    },
    dispose() {
      edge.remove();
      style.remove();
    },
  };
}
