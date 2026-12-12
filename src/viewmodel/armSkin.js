import * as THREE from 'three';

/**
 * Swaps the arm mesh of fps_animated_smg.glb for the original gloved hands and forearms
 * (tools/blender/fp_arms.py). The files are static meshes in the rig's centimetre space whose
 * `_joints` / `_weights` attributes index the joint names in `userData.bones`; here they become the
 * geometry and material of the authored SkinnedMesh, so every clip drives them unchanged.
 * Falls back to the authored arms (with a console error) when a file cannot be used.
 */
export function createArmSkin({ assetRoot, loader, renderer, url }) {
  let arm = null;
  assetRoot.traverse((obj) => {
    if (obj.isSkinnedMesh && obj.material?.name === 'arms') arm = obj;
  });
  const tiers = new Map();
  let wanted = null;

  async function load(tier) {
    const gltf = await loader.loadAsync(url(`assets/models/fp_arms${tier === 'Low' ? '_low' : ''}.glb`));
    let source = null;
    gltf.scene.traverse((obj) => {
      if (!source && obj.isMesh) source = obj;
    });
    const names = JSON.parse(source.userData.bones);
    const index = new Map(arm.skeleton.bones.map((bone, i) => [bone.name, i]));
    const remap = names.map((name) => index.get(THREE.PropertyBinding.sanitizeNodeName(name)) ?? 0);

    const geometry = source.geometry;
    const joints = geometry.attributes._joints;
    const skinIndex = new Uint16Array(joints.count * 4);
    for (let i = 0; i < joints.count; i++) {
      for (let k = 0; k < 4; k++) skinIndex[i * 4 + k] = remap[joints.getComponent(i, k)];
    }
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', geometry.attributes._weights);
    geometry.deleteAttribute('_joints');
    geometry.deleteAttribute('_weights');
    // Real centimetres -> the quantized bind space the authored skeleton expects.
    arm.updateMatrix();
    geometry.applyMatrix4(
      new THREE.Matrix4().copy(arm.matrix).invert().multiply(new THREE.Matrix4().makeScale(100, 100, 100))
    );
    geometry.name = `fp-arms-${tier}`;

    const material = source.material;
    material.name = 'arms';
    if (material.map) material.map.anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 4);
    material.envMapIntensity = 0.65;
    material.aoMapIntensity = 0.8;
    return { geometry, material, triangles: geometry.index.count / 3 };
  }

  async function setQuality(tier) {
    if (!arm) return;
    const key = tier === 'Low' ? 'Low' : 'High';
    wanted = key;
    try {
      if (!tiers.has(key)) tiers.set(key, load(key));
      const look = await tiers.get(key);
      if (wanted !== key) return;
      if (arm.geometry !== look.geometry) {
        arm.geometry = look.geometry;
        arm.material = look.material;
      }
    } catch (error) {
      tiers.delete(key);
      console.error('[viewmodel] glove model failed to load; keeping the authored arms.', error);
    }
  }

  return { setQuality };
}
