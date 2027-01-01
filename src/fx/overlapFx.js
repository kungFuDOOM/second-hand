/**
 * What level 9 shows on the glass: the small second sight of the Tandem-2, and the picture of a security camera. Both are
 * plain elements over the canvas. Hidden they are `visibility: hidden`, and they never take a touch. Dust, sparks and
 * splinters come from fx/transitFx.js, the shared pool of particles.
 */
const STYLE = `
.l9-layer { position: fixed; inset: 0; pointer-events: none; visibility: hidden; overflow: hidden; }
.l9-layer.on { visibility: visible; }
.l9-layer * { pointer-events: none; }
#l9-sight { z-index: 9; }
#l9-sight i { position: absolute; left: 0; top: 0; width: 26px; height: 26px; margin: -13px 0 0 -13px; box-sizing: border-box;
  color: var(--era, #58e0d2); will-change: transform; filter: drop-shadow(0 0 3px currentColor) drop-shadow(0 0 1px #000);
  background:
    linear-gradient(currentColor, currentColor) 0 0 / 8px 2px no-repeat, linear-gradient(currentColor, currentColor) 0 0 / 2px 8px no-repeat,
    linear-gradient(currentColor, currentColor) 100% 0 / 8px 2px no-repeat, linear-gradient(currentColor, currentColor) 100% 0 / 2px 8px no-repeat,
    linear-gradient(currentColor, currentColor) 0 100% / 8px 2px no-repeat, linear-gradient(currentColor, currentColor) 0 100% / 2px 8px no-repeat,
    linear-gradient(currentColor, currentColor) 100% 100% / 8px 2px no-repeat, linear-gradient(currentColor, currentColor) 100% 100% / 2px 8px no-repeat,
    radial-gradient(circle, currentColor 0 1.5px, transparent 2px) 50% 50% / 6px 6px no-repeat; }
#l9-cctv { z-index: 6; }
#l9-cctv .tint { position: absolute; inset: 0; background: rgba(120, 160, 150, 0.16); -webkit-backdrop-filter: grayscale(0.86) contrast(1.18) brightness(1.1); backdrop-filter: grayscale(0.86) contrast(1.18) brightness(1.1); }
#l9-cctv.low .tint { -webkit-backdrop-filter: none; backdrop-filter: none; background: rgba(110, 150, 140, 0.3); }
#l9-cctv .lines { position: absolute; inset: 0; background: repeating-linear-gradient(rgba(0, 0, 0, 0.24) 0 1px, transparent 1px 3px); }
#l9-cctv .grain { position: absolute; inset: -128px; opacity: 0.2; mix-blend-mode: overlay; }
#l9-cctv.low .grain { mix-blend-mode: normal; opacity: 0.08; }
#l9-cctv .edge { position: absolute; inset: 0; background: radial-gradient(ellipse at center, transparent 48%, rgba(0, 0, 0, 0.66) 100%); }
#l9-cctv .text { position: absolute; left: 5vw; top: calc(max(7dvh, (100dvh - 100vw / 2.39) / 2) + 2.4vh); color: #e6f2ea; white-space: pre;
  font: 600 clamp(12px, 1.5vw, 22px)/1.35 "Roboto Mono", "DejaVu Sans Mono", Menlo, Consolas, monospace; text-shadow: 0 0 4px #000; }
#l9-cctv .dead { position: absolute; inset: 0; background: #0b0f0e; visibility: hidden; }
#l9-cctv.gone .dead { visibility: visible; }
`;

/** Feeds of the last scene: what the corner of the picture says. */
export const FEEDS = Object.freeze({
  cctv_1: ['CAM 07  UNDERWAY 6 WEST', '02:14:'],
  cctv_2: ['CAM 09  UNDERWAY 6 MID', '02:15:'],
  cctv_3: ['CAM 11  UNDERWAY 6 EAST', '02:16:'],
});

function noiseTile() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const img = g.createImageData(128, 128);
  let s = 90210;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const v = s >>> 24;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

export function createOverlapFx({ container = document.body, camera, settings = null }) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  const make = (id, html) => {
    const el = document.createElement('div');
    el.id = id;
    el.className = 'l9-layer';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = html;
    container.append(el);
    return el;
  };
  const sight = make('l9-sight', '<i></i>');
  const mark = sight.firstChild;
  const cctv = make('l9-cctv', '<div class="tint"></div><div class="lines"></div><div class="grain"></div><div class="edge"></div><div class="text"></div><div class="dead"></div>');
  const grain = cctv.querySelector('.grain');
  const label = cctv.querySelector('.text');
  let feed = null;
  let clock = 0;
  let jump = 0;
  let shown = false;
  const v = camera.position.clone();

  return {
    /** Where slug two would go: { x, y, z } and the era it is in, or null. */
    setSight(target, era) {
      let on = false;
      if (target) {
        v.set(target.x, target.y, target.z).project(camera);
        if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1) {
          on = true;
          mark.style.transform = `translate3d(${((v.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((0.5 - v.y * 0.5) * innerHeight).toFixed(1)}px, 0)`;
          if (sight.dataset.era !== String(era)) {
            sight.dataset.era = String(era);
            sight.style.setProperty('--era', era === 0 ? '#ffc45a' : '#58e0d2');
          }
        }
      }
      if (on === shown) return;
      shown = on;
      sight.classList.toggle('on', on);
    },
    get sightOn() {
      return shown;
    },
    /** One of FEEDS, or null: the player's own eyes again. */
    setFeed(id, { low = false } = {}) {
      feed = FEEDS[id] ? id : null;
      clock = 0;
      if (feed && !grain.style.backgroundImage) grain.style.backgroundImage = `url(${noiseTile()})`; // painted when it is first wanted
      cctv.classList.toggle('on', Boolean(feed));
      cctv.classList.toggle('low', low);
      cctv.classList.remove('gone');
      if (feed) this.tick(0.001);
    },
    /** The picture is gone. */
    cut() {
      if (feed) cctv.classList.add('gone');
    },
    get feed() {
      return feed;
    },
    tick(dt) {
      if (!feed || !(dt > 0)) return;
      clock += dt;
      const [where, minute] = FEEDS[feed];
      const text = `${where}\n${minute}${String(Math.floor(21 + clock) % 60).padStart(2, '0')}  REC`;
      if (label.textContent !== text) label.textContent = text;
      jump -= dt;
      if (jump > 0) return;
      jump = settings?.state?.reducedFlash ? 0.25 : 0.06;
      const a = Math.floor(clock * 100);
      grain.style.transform = `translate3d(${(a * 37) % 97}px, ${(a * 53) % 89}px, 0)`;
    },
    dispose() {
      style.remove();
      sight.remove();
      cctv.remove();
    },
  };
}
