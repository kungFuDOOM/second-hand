/** Lets the unit tests load browser modules in plain node: Vite's env, a silent canvas, and the real level 5 worlds. */
import { registerHooks } from 'node:module';
import * as THREE from 'three';

const PLAIN_MATERIALS = `
  import * as THREE from 'three';
  const lazy = (make) => new Proxy({}, { get: (t, k) => (typeof k === 'symbol' ? undefined : (t[k] ??= make())) });
  const maps = () => ({ map: new THREE.Texture(), normalMap: new THREE.Texture() });
  export function createRecoveryMaterials() {
    return new Proxy({}, { get: (t, k) => (t[k] ??= k === 'own' ? {} : k === 'maps' ? lazy(maps) : new THREE.MeshStandardMaterial(maps())) });
  }`;

const PLAIN_SURFACES = `
  export const STENCILS = new Proxy({}, { get: () => [0, 0] });
  export function createRecoverySurfaces() { return {}; }`;

registerHooks({
  load(url, context, next) {
    // Painting the level's textures takes minutes without a real canvas, and nothing here looks at them.
    if (url.endsWith('/recovery/surfaces.js')) return { format: 'module', shortCircuit: true, source: PLAIN_SURFACES };
    if (url.endsWith('/recovery/materials.js')) return { format: 'module', shortCircuit: true, source: PLAIN_MATERIALS };
    const loaded = next(url, context);
    if (!url.includes('/src/') || !loaded.source) return loaded;
    const source = loaded.source.toString();
    return source.includes('import.meta.env') ? { ...loaded, source: source.replaceAll('import.meta.env', '({ BASE_URL: "/" })') } : loaded;
  },
});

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

/** The collision worlds level 5 is really played in, as recoveryLevel.js builds them. */
export async function buildRecoveryWorlds() {
  const { buildRecoveryLevel } = await import('../world/recovery/recoveryLevel.js');
  const materials = new Proxy({}, { get: (t, k) => (typeof k === 'symbol' ? undefined : (t[k] ??= new THREE.MeshStandardMaterial())) });
  const createBatcher = () => new Proxy({ materials: {} }, { get: (t, k) => (k in t ? t[k] : /build|flush/i.test(String(k)) ? () => [] : () => undefined) });
  return buildRecoveryLevel({ scene: new THREE.Scene(), kit: { materials, createBatcher } });
}
