/** Lets the unit tests load browser modules in plain node: Vite's env, a silent canvas, and the real level 5 worlds. */
import { registerHooks } from 'node:module';
import * as THREE from 'three';

const plainMaterials = (name) => `
  import * as THREE from 'three';
  const lazy = (make) => new Proxy({}, { get: (t, k) => (typeof k === 'symbol' ? undefined : (t[k] ??= make())) });
  const maps = () => ({ map: new THREE.Texture(), normalMap: new THREE.Texture() });
  export function create${name}Materials() {
    return new Proxy({}, { get: (t, k) => (t[k] ??= k === 'own' || k === 'uniforms' ? lazy(() => new THREE.MeshStandardMaterial(maps())) : k === 'maps' ? lazy(maps) : new THREE.MeshStandardMaterial(maps())) });
  }`;

const PLAIN_SURFACES = `
  export const STENCILS = new Proxy({}, { get: () => [0, 0] });
  export function createRecoverySurfaces() { return {}; }`;

let plainLook = false; // other tests look at the real materials
registerHooks({
  load(url, context, next) {
    // Painting the level's textures takes minutes without a real canvas, and nothing here looks at them.
    if (url.endsWith('/recovery/surfaces.js')) return { format: 'module', shortCircuit: true, source: PLAIN_SURFACES };
    const look = /\/(scrubber|spine|harbour|recovery)\/materials\.js$/.exec(url)?.[1];
    if (look && (look === 'recovery' || plainLook)) return { format: 'module', shortCircuit: true, source: plainMaterials(look[0].toUpperCase() + look.slice(1)) };
    const loaded = next(url, context);
    if (!url.includes('/src/') || !loaded.source) return loaded;
    const source = loaded.source.toString();
    return source.includes('import.meta.env') ? { ...loaded, source: source.replaceAll('import.meta.env', '({ BASE_URL: "/" })') } : loaded;
  },
});

globalThis.ImageData ??= class {
  constructor(a, b, c) {
    Object.assign(this, typeof a === 'number' ? pixels(a, b) : { data: a, width: b, height: c });
  }
};
const pixels = (w, h) => ({ data: new Uint8ClampedArray(4 * w * h), width: w, height: h });
const context2d = new Proxy(
  {
    measureText: () => ({ width: 10 }),
    getImageData: (x, y, w, h) => pixels(w, h),
    createImageData: pixels,
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  },
  { get: (t, k) => (k in t ? t[k] : () => undefined) }
);
const canvas = () => ({ width: 1, height: 1, style: {}, getContext: () => context2d, addEventListener() {} });
globalThis.document ??= { createElement: canvas, createElementNS: canvas };

const BUILDERS = {
  scrubber: async () => (await import('../world/scrubber/scrubberLevel.js')).buildScrubberLevel,
  spine: async () => (await import('../world/spine/spineLevel.js')).buildSpineLevel,
  harbour: async () => (await import('../world/harbour/harbourLevel.js')).buildHarbourLevel,
  recovery: async () => (await import('../world/recovery/recoveryLevel.js')).buildRecoveryLevel,
};

/** The collision worlds and cover points a level is really played in, as its own builder makes them. */
export async function buildLevelWorlds(name) {
  plainLook = true;
  const build = await BUILDERS[name]();
  const materials = new Proxy({}, { get: (t, k) => (typeof k === 'symbol' ? undefined : (t[k] ??= new THREE.MeshStandardMaterial())) });
  const createBatcher = () => new Proxy({ materials: {} }, { get: (t, k) => (k in t ? t[k] : /build|flush/i.test(String(k)) ? () => [] : () => undefined) });
  return build({ scene: new THREE.Scene(), kit: { materials, createBatcher } });
}

export const buildRecoveryWorlds = () => buildLevelWorlds('recovery');
