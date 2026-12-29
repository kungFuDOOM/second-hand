import * as THREE from 'three';

/**
 * The GTAO normal pass draws instanced FX quads (no normal attribute) with its override material.
 * That variant only compiles if draw order happens to force it, so request it explicitly.
 */
function compileInstancedNormalPass({ renderer, scene, camera, post }) {
  const gtao = post?.passes?.gtaoPass;
  if (!gtao) return;
  const target = renderer.getRenderTarget();
  renderer.setRenderTarget(gtao.normalRenderTarget);
  for (const withNormal of [false, true]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    if (withNormal) {
      geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    }
    const mesh = new THREE.InstancedMesh(geometry, gtao.normalMaterial, 1);
    renderer.compile(mesh, camera, scene);
    mesh.dispose();
    geometry.dispose();
  }
  renderer.setRenderTarget(target);
}

// Never disposed: disposing it would release the programs it holds for the shadow pass.
const shadowWarmMaterial = new THREE.MeshDepthMaterial();
const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };

/**
 * three.js draws most shadow casters with one shared depth material, and only picks its program again when
 * the caster kind changes (plain, skinned, instanced), not when the map does. So which variants get compiled
 * depends on draw order: an untextured door right after a soldier needs one the warm frames may never hit.
 * Compile one per distinct kind of caster in the scene, hidden levels included.
 */
function compileShadowCasters({ renderer, scene, camera }) {
  let shadowTarget = null;
  const casters = new Map();
  scene.traverse((o) => {
    if (o.isDirectionalLight && o.castShadow) shadowTarget ??= o.shadow.map;
    if (!o.isMesh || !o.castShadow || o.customDepthMaterial) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      const key = [
        o.isSkinnedMesh, o.isInstancedMesh, Boolean(o.instanceColor), Boolean(o.geometry.attributes.normal),
        m.map?.channel, m.alphaMap?.channel, m.alphaTest > 0, m.shadowSide ?? SHADOW_SIDE[m.side],
      ].join();
      if (!casters.has(key)) casters.set(key, [o, m]);
    }
  });
  if (!shadowTarget) return;
  const target = renderer.getRenderTarget();
  const { fog } = scene;
  renderer.setRenderTarget(shadowTarget);
  scene.fog = null; // the shadow pass draws without a scene, so its programs have no fog
  for (const [object, material] of casters.values()) {
    shadowWarmMaterial.map = material.map ?? null;
    shadowWarmMaterial.alphaMap = material.alphaMap ?? null;
    shadowWarmMaterial.alphaTest = material.alphaTest;
    shadowWarmMaterial.side = material.shadowSide ?? SHADOW_SIDE[material.side];
    const proxy = object.clone(false);
    proxy.material = shadowWarmMaterial;
    proxy.visible = true;
    renderer.compile(proxy, camera, scene);
    if (proxy.isInstancedMesh) proxy.dispose();
  }
  shadowWarmMaterial.map = null;
  shadowWarmMaterial.alphaMap = null;
  scene.fog = fog;
  renderer.setRenderTarget(target);
}

const yieldFrame = () => new Promise((resolve) => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
  else setTimeout(resolve, 0);
});

async function compileScene(renderer, scene, camera) {
  if (typeof renderer.compileAsync === 'function') {
    await renderer.compileAsync(scene, camera);
    return;
  }
  renderer.compile(scene, camera);
  await yieldFrame();
}

/**
 * A program depends on where it draws: the screen is sRGB, the composer's target linear. Compiling with no target set only
 * makes the first kind, so whatever the warm frames do not show (the flash sprite in a hidden gun) would compile its second
 * kind in play. This makes the second kind for everything in the scene, shown or not.
 */
async function compileForComposer(renderer, scene, camera, post) {
  const target = renderer.getRenderTarget();
  renderer.setRenderTarget(post.composer.readBuffer);
  renderer.compile(scene, camera);
  renderer.setRenderTarget(target);
  await yieldFrame();
}

/**
 * Pre-compiles shaders for both the world scene (across all timeline layers)
 * and the viewmodel scene, then renders two warm frames through the full
 * EffectComposer stack before the loading screen is dismissed.
 * Compilation is spread across frames so the main thread can paint the loading bar.
 * `hiddenToo`: also compile what the warm frames do not show, the way the composer will draw it.
 */
export async function warmupRenderer({
  renderer,
  scene,
  camera,
  vmScene,
  vmCamera,
  post,
  lighting = null,
  beforeWarmup = null,
  afterWarmup = null,
  warmFrames = 2,
  hiddenToo = false,
  onProgress = null,
}) {
  const startMs = performance.now();
  const report = (p, text) => onProgress?.(p, text);

  // Wait for SMAAPass data-URI lookup textures to finish decoding if enabled.
  const smaa = post?.passes?.smaaPass;
  if (smaa && smaa.enabled) {
    const images = [smaa._areaTexture?.image, smaa._searchTexture?.image].filter(Boolean);
    await Promise.all(
      images.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        });
      })
    );
  }

  // Temporarily enable shared (0), THEN (1), and NOW (2) layers and reveal
  // prebuilt transient meshes (e.g. shift denial wireframe) during compile & warmup.
  const savedLayerMask = camera.layers.mask;
  const savedTimeline = lighting ? lighting.timeline : 0;
  camera.layers.enable(0);
  camera.layers.enable(1);
  camera.layers.enable(2);

  if (beforeWarmup) beforeWarmup();

  report(0.15, 'Compiling world shaders...');
  await compileScene(renderer, scene, camera);
  await yieldFrame();
  if (vmScene && vmCamera) {
    report(0.4, 'Compiling weapon shaders...');
    await compileScene(renderer, vmScene, vmCamera);
    await yieldFrame();
  }
  if (hiddenToo) {
    await compileForComposer(renderer, scene, camera, post);
    if (vmScene && vmCamera) await compileForComposer(renderer, vmScene, vmCamera, post);
  }
  compileInstancedNormalPass({ renderer, scene, camera, post });
  await yieldFrame();

  const compileMs = performance.now() - startMs;

  // Render hidden warmup frames across both timeline lighting/env states through the full composer.
  const warmStartMs = performance.now();
  const totalFrames = Math.max(2, warmFrames);
  for (let i = 0; i < totalFrames; i++) {
    report(0.55 + (0.3 * i) / totalFrames, `Warming ${i % 2 === 0 ? '2411' : '2650'} lighting...`);
    if (lighting) {
      const t = i % 2;
      lighting.setTimeline(t);
      post.setTimeline(t);
    }
    post.render(1 / 60);
    await yieldFrame();
  }
  report(0.9, 'Warming shadow shaders...');
  compileShadowCasters({ renderer, scene, camera }); // after a frame, so the shadow map exists
  await yieldFrame();
  const warmMs = performance.now() - warmStartMs;

  // Restore original active timeline, lighting, and transient mesh visibility.
  if (afterWarmup) afterWarmup();
  if (lighting) {
    lighting.setTimeline(savedTimeline);
    post.setTimeline(savedTimeline);
  }
  camera.layers.mask = savedLayerMask;

  return {
    compileMs: Number(compileMs.toFixed(1)),
    warmMs: Number(warmMs.toFixed(1)),
    totalMs: Number((performance.now() - startMs).toFixed(1)),
    warmFrames: totalFrames,
    programs: renderer.info.programs ? renderer.info.programs.length : 0,
  };
}
