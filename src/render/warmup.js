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
  lighting = null,
  beforeWarmup = null,
  afterWarmup = null,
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

  // Temporarily enable shared (0), THEN (1), and NOW (2) layers and reveal
  // prebuilt transient meshes (e.g. shift denial wireframe) during compile & warmup.
  const savedLayerMask = camera.layers.mask;
  const savedTimeline = lighting ? lighting.timeline : 0;
  camera.layers.enable(0);
  camera.layers.enable(1);
  camera.layers.enable(2);

  if (beforeWarmup) beforeWarmup();

  renderer.compile(scene, camera);
  if (vmScene && vmCamera) {
    renderer.compile(vmScene, vmCamera);
  }
  compileInstancedNormalPass({ renderer, scene, camera, post });

  const compileMs = performance.now() - startMs;

  // Render hidden warmup frames across both timeline lighting/env states through the full composer.
  const warmStartMs = performance.now();
  const totalFrames = Math.max(2, warmFrames);
  for (let i = 0; i < totalFrames; i++) {
    if (lighting) {
      const t = i % 2;
      lighting.setTimeline(t);
      post.setTimeline(t);
    }
    post.render(1 / 60);
  }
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
