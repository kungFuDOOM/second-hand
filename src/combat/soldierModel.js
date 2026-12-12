import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildGearKit } from './soldierGear.js';

/**
 * Enemy soldier model loader (public/assets/models/enemy_soldier.glb, Quaternius "SWAT", CC0).
 *
 * Loads the GLB once and turns it into a reusable template:
 * - The 9 skinned primitives (Legs, Feet, Body, Head; all bound to the same 62 bone skeleton)
 *   are merged into ONE SkinnedMesh with 4 material groups (body, gear, skin, visor), so each
 *   enemy costs 4 draw calls and shares geometry with every other enemy.
 * - The template is scaled so the Idle_Gun pose is exactly `height` tall with feet at y = 0,
 *   facing local +Z (the enemy yaw convention).
 * - A `enemy-weapon-mount` node is parented to the right wrist, oriented so that in the
 *   Idle_Gun_Pointing pose its +Z points straight down the aim line (model forward).
 * Per enemy, call `cloneSoldier(asset)` (SkeletonUtils clone) and drive it with its own mixer.
 */

export const SOLDIER_MODEL_PATH = 'assets/models/enemy_soldier.glb';

// Source material name -> runtime slot (tinted per faction in enemies.js).
const SLOT_BY_SOURCE_MATERIAL = Object.freeze({
  Swat: 'body',
  Swat_Black: 'gear',
  Skin: 'skin',
  Visor: 'visor',
});
export const SOLDIER_MATERIAL_SLOTS = Object.freeze(['body', 'gear', 'skin', 'visor']);

const CLIP_PREFIX = 'CharacterArmature|';
const REQUIRED_CLIPS = Object.freeze([
  'Idle_Gun',
  'Idle_Gun_Pointing',
  'Idle_Gun_Shoot',
  'Walk',
  'Run',
  'Run_Shoot',
  'Run_Back',
  'Run_Left',
  'Run_Right',
  'HitRecieve',
  'HitRecieve_2',
  'Death',
]);

// Grip point relative to the right wrist in the pointing pose (model metres, +Z forward).
const WEAPON_GRIP_OFFSET = new THREE.Vector3(0.0, -0.01, 0.06);

function assetUrl(relPath) {
  const base = import.meta.env?.BASE_URL || '/';
  return `${base}${relPath}`;
}

function sampleClipPose(root, clip, time) {
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.play();
  mixer.setTime(time);
  root.updateMatrixWorld(true);
  return () => {
    action.stop();
    mixer.uncacheRoot(root);
  };
}

// Faces meeting at less than this angle share smooth normals; harder edges stay crisp.
const CREASE_ANGLE = (58 * Math.PI) / 180;
const DETAIL_UV_PER_METRE = 2.0;

/**
 * The source mesh is faceted (one normal per face) and has no usable UVs. Re-derive creased
 * smooth normals (skin attributes survive: toCreasedNormals only rewrites normals) and add a
 * box-projected UV set in bind-pose metres so the fabric weave normal map has something to sample.
 */
function smoothAndMap(source) {
  const src = source.clone();
  if (src.attributes.uv) src.deleteAttribute('uv');
  const g = toCreasedNormals(src, CREASE_ANGLE);
  src.dispose();
  const pos = g.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.crossVectors(b.clone().sub(a), c.clone().sub(a));
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const v = k === 0 ? a : k === 1 ? b : c;
      let u;
      let w;
      if (ax >= ay && ax >= az) {
        u = v.z;
        w = v.y;
      } else if (ay >= az) {
        u = v.x;
        w = v.z;
      } else {
        u = v.x;
        w = v.y;
      }
      uv[(i + k) * 2] = u * DETAIL_UV_PER_METRE;
      uv[(i + k) * 2 + 1] = w * DETAIL_UV_PER_METRE;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/**
 * Merges all skinned primitives into one multi-group SkinnedMesh. Throws when the parts do not
 * share one skeleton and bind matrix (the caller then falls back to primitive soldiers).
 */
function mergeSkinnedParts(sceneRoot) {
  sceneRoot.updateMatrixWorld(true);
  const parts = [];
  sceneRoot.traverse((obj) => {
    if (obj.isSkinnedMesh) parts.push(obj);
  });
  if (parts.length === 0) throw new Error('enemy soldier GLB has no skinned meshes');

  const ref = parts[0];
  for (const p of parts) {
    const sameBones =
      p.skeleton.bones.length === ref.skeleton.bones.length &&
      p.skeleton.bones.every((b, i) => b === ref.skeleton.bones[i]);
    if (!sameBones || !p.bindMatrix.equals(ref.bindMatrix) || !p.matrixWorld.equals(ref.matrixWorld)) {
      throw new Error(`enemy soldier part "${p.name}" does not share the reference skeleton/bind pose`);
    }
  }

  const bySlot = new Map(SOLDIER_MATERIAL_SLOTS.map((s) => [s, []]));
  for (const p of parts) {
    const srcMat = Array.isArray(p.material) ? p.material[0] : p.material;
    const slot = SLOT_BY_SOURCE_MATERIAL[srcMat?.name] || 'gear';
    bySlot.get(slot).push(smoothAndMap(p.geometry));
  }

  const slotGeoms = [];
  const slots = [];
  for (const slot of SOLDIER_MATERIAL_SLOTS) {
    const list = bySlot.get(slot);
    if (list.length === 0) continue;
    const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (!merged) throw new Error(`failed to merge soldier slot "${slot}"`);
    slotGeoms.push(merged);
    slots.push(slot);
  }
  const geometry = mergeGeometries(slotGeoms, true);
  if (geometry) geometry.computeBoundingSphere();
  if (!geometry) throw new Error('failed to merge soldier geometry');
  geometry.name = 'enemy-soldier-geometry';

  const placeholder = slots.map(() => new THREE.MeshStandardMaterial());
  const mesh = new THREE.SkinnedMesh(geometry, placeholder);
  mesh.name = 'enemy-soldier-mesh';
  ref.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
  sceneRoot.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(ref.skeleton, ref.bindMatrix);

  for (const p of parts) {
    const parent = p.parent;
    parent.remove(p);
    p.geometry.dispose();
    if (parent !== sceneRoot && parent.children.length === 0 && parent.parent) {
      parent.parent.remove(parent);
    }
  }
  for (const g of slotGeoms) g.dispose();
  return { mesh, slots };
}

/**
 * Turns a parsed soldier glTF into the shared template asset. Throws when the asset is unusable.
 */
export function buildSoldierAsset(gltf, { height = 1.8 } = {}) {
  const clips = new Map();
  for (const clip of gltf.animations) {
    const short = clip.name.startsWith(CLIP_PREFIX) ? clip.name.slice(CLIP_PREFIX.length) : clip.name;
    clips.set(short, clip);
  }
  const missing = REQUIRED_CLIPS.filter((n) => !clips.has(n));
  if (missing.length > 0) throw new Error(`enemy soldier GLB is missing clips: ${missing.join(', ')}`);

  const sceneRoot = gltf.scene;
  sceneRoot.name = 'enemy-soldier-asset';
  const { mesh, slots } = mergeSkinnedParts(sceneRoot);

  const template = new THREE.Group();
  template.name = 'enemy-soldier-template';
  template.add(sceneRoot);

  // Fit height and ground the feet using the standing gun idle pose.
  let restore = sampleClipPose(sceneRoot, clips.get('Idle_Gun'), 0);
  const box = new THREE.Box3().setFromObject(sceneRoot, true);
  restore();
  const rawHeight = box.max.y - box.min.y;
  if (!(rawHeight > 0.1)) throw new Error(`enemy soldier has invalid height ${rawHeight}`);
  const scale = height / rawHeight;
  sceneRoot.scale.setScalar(scale);
  sceneRoot.position.y = -box.min.y * scale;
  template.updateMatrixWorld(true);

  // Armor kit: authored against the standing gun idle pose, converted to bind space once.
  restore = sampleClipPose(sceneRoot, clips.get('Idle_Gun'), 0);
  template.updateMatrixWorld(true);
  const gearKit = buildGearKit(sceneRoot, mesh);
  restore();
  template.updateMatrixWorld(true);

  const bone = (name) => {
    const b = sceneRoot.getObjectByName(name);
    if (!b) throw new Error(`enemy soldier is missing bone ${name}`);
    return b;
  };
  const wrist = bone('WristR');
  const body = bone('Body');
  const upperLegs = [bone('UpperLegL'), bone('UpperLegR')];
  const lowerLegs = [bone('LowerLegL'), bone('LowerLegR')];
  bone('Head');

  // Weapon mount on the right wrist: identity orientation in model space while pointing.
  restore = sampleClipPose(sceneRoot, clips.get('Idle_Gun_Pointing'), 0);
  const wristPos = wrist.getWorldPosition(new THREE.Vector3());
  const desired = new THREE.Matrix4().compose(
    wristPos.add(WEAPON_GRIP_OFFSET),
    new THREE.Quaternion(),
    new THREE.Vector3(1, 1, 1)
  );
  const local = new THREE.Matrix4().copy(wrist.matrixWorld).invert().multiply(desired);
  const mount = new THREE.Object3D();
  mount.name = 'enemy-weapon-mount';
  local.decompose(mount.position, mount.quaternion, mount.scale);
  wrist.add(mount);

  // Cover crouch rig: hip-to-ankle length and how a model-space drop maps into Body's parent space.
  const hipPos = upperLegs[0].getWorldPosition(new THREE.Vector3());
  const ankle = sceneRoot.getObjectByName('LowerLegL_end');
  const anklePos = ankle ? ankle.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(hipPos.x, 0, hipPos.z);
  const legLength = Math.max(0.3, hipPos.y - anklePos.y);
  const parentInv = new THREE.Matrix4().copy(body.parent.matrixWorld).invert();
  const p0 = new THREE.Vector3(0, 1, 0).applyMatrix4(parentInv);
  const p1 = new THREE.Vector3(0, 0, 0).applyMatrix4(parentInv);
  const bodyDropPerMetre = p1.sub(p0); // local delta for a 1 m downward model-space move
  restore();

  // Skinned bounds are computed once from a pose; widen them so the death pose (lying ~1.5 m
  // behind the feet) is never frustum culled while still on screen.
  mesh.computeBoundingSphere();
  mesh.boundingSphere.radius *= 2.0;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  template.updateMatrixWorld(true);

  return {
    template,
    clips,
    slots,
    gearKit,
    height,
    scale,
    rig: {
      legLength, // template space is metres
      bodyDropPerMetre,
    },
  };
}

/**
 * Loads and prepares the soldier template. Resolves to null (after logging the reason) when the
 * asset cannot be used, so the caller keeps the primitive soldier fallback.
 */
export async function loadSoldierModel({ height = 1.8 } = {}) {
  try {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(assetUrl(SOLDIER_MODEL_PATH));
    const asset = buildSoldierAsset(gltf, { height });
    const mesh = findSoldierMesh(asset.template);
    console.info(
      `[enemies] soldier model ready: ${mesh.skeleton.bones.length} bones, ${asset.slots.length} material groups, ` +
        `${asset.clips.size} clips, scale ${asset.scale.toFixed(3)}`
    );
    return asset;
  } catch (error) {
    console.error(
      '[enemies] Failed to load enemy soldier model; falling back to primitive soldiers.',
      error
    );
    return null;
  }
}

export function findSoldierMesh(obj) {
  let found = null;
  obj.traverse((child) => {
    if (!found && child.isSkinnedMesh) found = child;
  });
  return found;
}

const _qWorld = new THREE.Quaternion();
const _qR = new THREE.Quaternion();
const _side = new THREE.Vector3();
const _hip = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _ankle = new THREE.Vector3();
const _u = new THREE.Vector3();
const _w = new THREE.Vector3();
const _dq = new THREE.Quaternion();

// Express a world-space rotation `qR` as a right-multiplied local delta for `bone`.
function localDelta(bone, qR, out) {
  bone.getWorldQuaternion(_qWorld);
  return out.copy(_qWorld).invert().multiply(qR).multiply(_qWorld);
}

/**
 * Procedural cover crouch layered on top of the mixer pose (the model ships no crouch clip):
 * lowers the Body bone by `drop` metres, then solves each leg as a two-bone IK chain so the
 * ankles stay where the clip planted them (knees fold forward, torso stays upright). Call undo()
 * before every mixer update and apply() after it, so the offset never accumulates on bones a
 * clip does not animate.
 */
export function createSoldierCrouch(model, rig) {
  const body = model.getObjectByName('Body');
  const legs = ['L', 'R'].map((side) => ({
    thigh: model.getObjectByName(`UpperLeg${side}`),
    shin: model.getObjectByName(`LowerLeg${side}`),
    end: model.getObjectByName(`LowerLeg${side}_end`),
    target: new THREE.Vector3(),
    dqThigh: new THREE.Quaternion(),
    dqShin: new THREE.Quaternion(),
  }));
  let applied = 0;

  function undo() {
    if (applied <= 0) return;
    body.position.addScaledVector(rig.bodyDropPerMetre, -applied);
    for (const leg of legs) {
      leg.thigh.quaternion.multiply(leg.dqThigh.invert());
      leg.shin.quaternion.multiply(leg.dqShin.invert());
    }
    applied = 0;
  }

  function apply(drop) {
    if (drop < 1e-3) return;
    model.updateMatrixWorld(true);
    for (const leg of legs) leg.end.getWorldPosition(leg.target);
    // Model side axis (+X) in world space: the knee bend axis for a straight leg.
    model.getWorldQuaternion(_qWorld);
    _side.set(1, 0, 0).applyQuaternion(_qWorld);

    body.position.addScaledVector(rig.bodyDropPerMetre, drop);
    body.updateMatrixWorld(true);

    for (const leg of legs) {
      leg.thigh.getWorldPosition(_hip);
      leg.shin.getWorldPosition(_knee);
      leg.end.getWorldPosition(_ankle);
      const l1 = _hip.distanceTo(_knee);
      const l2 = _knee.distanceTo(_ankle);
      const reach = Math.min(Math.max(_hip.distanceTo(leg.target), Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);

      // Knee: bend until hip-to-ankle distance equals the reach to the planted ankle. Bending in
      // the sagittal plane (about the side axis) folds knees forward, not outward; a second pass
      // corrects for legs that are not exactly in that plane.
      const bendWanted =
        Math.PI - Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + l2 * l2 - reach * reach) / (2 * l1 * l2))));
      leg.dqShin.identity();
      for (let pass = 0; pass < 2; pass++) {
        _u.subVectors(_knee, _hip).normalize();
        _w.subVectors(_ankle, _knee).normalize();
        const bendNow = Math.acos(Math.min(1, Math.max(-1, _u.dot(_w))));
        _qR.setFromAxisAngle(_side, bendWanted - bendNow);
        localDelta(leg.shin, _qR, _dq);
        leg.shin.quaternion.multiply(_dq);
        leg.dqShin.multiply(_dq);
        leg.shin.updateMatrixWorld(true);
        leg.end.getWorldPosition(_ankle);
      }

      // Thigh: swing the chain about the hip so the ankle lands back on its planted spot.
      _u.subVectors(_ankle, _hip).normalize();
      _w.subVectors(leg.target, _hip).normalize();
      _qR.setFromUnitVectors(_u, _w);
      localDelta(leg.thigh, _qR, leg.dqThigh);
      leg.thigh.quaternion.multiply(leg.dqThigh);
      leg.thigh.updateMatrixWorld(true);
    }
    applied = drop;
  }

  return {
    apply,
    undo,
    get applied() {
      return applied;
    },
  };
}
