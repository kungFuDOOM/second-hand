/**
 * Procedural CanvasTextures keep their 2D canvas after the GPU upload. On phones that
 * canvas store is a large share of tab memory, so drop the CPU copy once the texture is
 * on the GPU. Context restore rebuilds the mission, which paints the canvases again.
 */
import * as THREE from 'three';

const released = new WeakSet();

export function releaseCanvasTexture(texture, renderer) {
  if (!texture?.isTexture || released.has(texture)) return false;
  const image = texture.image;
  if (!(typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement)) return false;
  if (image.width <= 1 && image.height <= 1) return false;
  try {
    renderer?.initTexture?.(texture);
  } catch {
    return false;
  }
  image.width = 1;
  image.height = 1;
  released.add(texture);
  return true;
}

export function releaseSceneCanvases(root, renderer) {
  let count = 0;
  const visitMaterial = (material) => {
    if (!material) return;
    for (const key of Object.keys(material)) {
      const value = material[key];
      if (value?.isTexture && releaseCanvasTexture(value, renderer)) count += 1;
    }
    if (material.uniforms) {
      for (const uniform of Object.values(material.uniforms)) {
        if (uniform?.value?.isTexture && releaseCanvasTexture(uniform.value, renderer)) count += 1;
      }
    }
  };
  root?.traverse?.((object) => {
    if (object.material) {
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) visitMaterial(material);
    }
  });
  return count;
}

/** Half-size procedural maps on Low / phones; High stays at the authored size. */
export function canvasSize(size, quality) {
  const n = Math.max(1, Math.round(Number(size) || 1));
  return quality === 'Low' ? Math.max(32, Math.round(n * 0.5)) : n;
}

export function markTextureUploaded(texture) {
  if (texture) texture.needsUpdate = true;
  return texture;
}

export { THREE };
