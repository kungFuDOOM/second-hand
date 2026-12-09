/**
 * Pre-compiles shaders for both the world scene (across all timeline layers)
 * and the viewmodel scene, then renders two warm frames through the full
 * EffectComposer stack before the loading screen is dismissed.
 */
export async function warmupRenderer({
  renderer,
  scene,
  camera,
  vmScene,
  vmCamera,
  post,
  warmFrames = 2,
}) {
  const startMs = performance.now();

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

  // Temporarily enable shared (0), THEN (1), and NOW (2) layers during compile.
  const savedLayerMask = camera.layers.mask;
  camera.layers.enable(0);
  camera.layers.enable(1);
  camera.layers.enable(2);

  renderer.compile(scene, camera);
  if (vmScene && vmCamera) {
    renderer.compile(vmScene, vmCamera);
  }

  const compileMs = performance.now() - startMs;

  // Render hidden warmup frames through the full post-processing stack.
  const warmStartMs = performance.now();
  for (let i = 0; i < warmFrames; i++) {
    post.render(1 / 60);
  }
  const warmMs = performance.now() - warmStartMs;

  // Restore original active timeline layer mask.
  camera.layers.mask = savedLayerMask;

  return {
    compileMs: Number(compileMs.toFixed(1)),
    warmMs: Number(warmMs.toFixed(1)),
    totalMs: Number((performance.now() - startMs).toFixed(1)),
    warmFrames,
    programs: renderer.info.programs ? renderer.info.programs.length : 0,
  };
}
