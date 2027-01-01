/** Everything heavy about the cast, loaded by index.js when a mission wants people. */
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { findSoldierMesh } from '../combat/soldierModel.js';
import { buildPerson } from './build.js';
import { PEOPLE } from './people.js';
import { CROWD_LOOKS } from './crowdLooks.js';
import { createCrowd } from './crowd.js';

export { createCrowd };

const pause = () => new Promise((done) => setTimeout(done, 0));

/** Puts a body on an actor (or any clone of the soldier template). */
export function dress(root, body) {
  root.userData.castMesh ??= findSoldierMesh(root);
  const mesh = root.userData.castMesh;
  if (mesh.geometry === body.geometry) return;
  mesh.geometry = body.geometry;
  mesh.material = body.material;
  root.scale.setScalar(body.height);
}

export function createStudio({ asset, scene }) {
  const made = new Map(); // `${name}/${tier}` -> body, or a list of them for a crowd
  let warm = null;
  let warmCrowd = null; // stays as long as the crowd's bodies: its shaders go with its last material

  const lists = (entry) => (Array.isArray(entry) ? entry : [entry]);

  const hasCrowd = () => [...made.keys()].some((key) => key.startsWith('crowd-'));

  async function make(name, tier) {
    if (!name.startsWith('crowd-')) {
      const spec = PEOPLE[name];
      return Object.assign(buildPerson(asset, tier, spec), { height: spec.height });
    }
    // Crowds always wear the light meshes, in the colours that are on the card already.
    const list = [];
    for (const spec of CROWD_LOOKS[name.slice(6)]) {
      list.push(Object.assign(buildPerson(asset, 'Low', spec, { textures: tier, faceSize: 256 }), { height: spec.height, look: spec }));
      await pause();
    }
    return list;
  }

  const studio = {
    async build(names, tier) {
      await Promise.all([asset.loadTier(tier), names.some((n) => n.startsWith('crowd-')) ? asset.loadTier('Low') : null]);
      for (const name of names) {
        const key = `${name}/${tier}`;
        if (made.has(key)) continue;
        const body = await make(name, tier);
        if (made.has(key)) lists(body).forEach((b) => b.dispose()); // asked for twice at once
        else made.set(key, body);
        await pause();
      }
    },
    body: (name, tier) => made.get(`${name}/${tier}`) ?? null,
    names: () => [...new Set([...made.keys()].map((key) => key.split('/')[0]))],
    /** The near bodies of a crowd, in whichever tier is there. */
    crowdBodies: (era) => made.get(`crowd-${era}/High`) ?? made.get(`crowd-${era}/Low`) ?? null,
    drop(keep) {
      for (const [key, entry] of made) {
        const [name, tier] = key.split('/');
        if (keep(name, tier)) continue;
        lists(entry).forEach((b) => b.dispose());
        made.delete(key);
      }
      if (hasCrowd()) return;
      warmCrowd?.dispose();
      warmCrowd = null;
    },
    /** Draws every body once, wherever the camera is, so that nothing compiles or uploads in play. */
    setWarmupVisible(on) {
      if (!on) {
        warm?.removeFromParent();
        warm?.traverse((o) => o.isSkinnedMesh && o.skeleton.dispose());
        warm = null;
        return;
      }
      if (warm || made.size === 0) return;
      warm = new THREE.Group();
      warm.name = 'cast-warmup';
      const rig = clone(asset.template);
      const pattern = findSoldierMesh(rig);
      for (const body of [...made.values()].flat()) {
        const mesh = new THREE.SkinnedMesh(body.geometry, body.material);
        mesh.bind(pattern.skeleton, pattern.bindMatrix);
        mesh.boundingSphere = asset.mesh.boundingSphere;
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        pattern.parent.add(mesh);
        mesh.position.copy(pattern.position);
        mesh.quaternion.copy(pattern.quaternion);
        mesh.scale.copy(pattern.scale);
      }
      pattern.removeFromParent();
      warm.add(rig);
      if (hasCrowd()) {
        // The figures in the distance have shaders of their own.
        warmCrowd ??= createCrowd({ places: [{ x: 0, y: 0, z: 0 }], near: 0 });
        warmCrowd.mesh.traverse((o) => o.layers.set(0));
        warm.add(warmCrowd.mesh);
      }
      scene.add(warm);
      warm.updateMatrixWorld(true);
    },
    /** One more body for a crowd to put on whom it likes. */
    createRig() {
      const root = new THREE.Group();
      const model = clone(asset.template);
      root.add(model);
      const mesh = findSoldierMesh(root);
      mesh.boundingSphere = asset.mesh.boundingSphere;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return { root, model, mesh, mixer: new THREE.AnimationMixer(model) };
    },
    clip: (name) => asset.clips.get(name),
  };
  return studio;
}
