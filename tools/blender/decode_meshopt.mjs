// Blender cannot import EXT_meshopt_compression, so this dumps the arm rig of fps_animated_smg.glb
// (decoded with three's own decoder) as plain JSON for fp_arms.py: joint names and bind positions,
// plus the arm mesh in bind world space with its skin weights. No file of the source model ships in
// the output of fp_arms.py; it is only the form and the joints the new gloves are fitted to.
//
// Usage: node tools/blender/decode_meshopt.mjs <out.json>

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const SRC = fileURLToPath(new URL('../../public/assets/models/fps_animated_smg.glb', import.meta.url));
const out = process.argv[2];
if (!out) throw new Error('usage: decode_meshopt.mjs <out.json>');

await MeshoptDecoder.ready;
const data = readFileSync(SRC);
const jsonLength = data.readUInt32LE(12);
const doc = JSON.parse(data.subarray(20, 20 + jsonLength).toString());
const bin = data.subarray(20 + jsonLength + 8);

const views = doc.bufferViews.map((view) => {
  const ext = view.extensions?.EXT_meshopt_compression;
  if (!ext) return bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  const target = new Uint8Array(ext.count * ext.byteStride);
  const source = bin.subarray(ext.byteOffset || 0, (ext.byteOffset || 0) + ext.byteLength);
  MeshoptDecoder.decodeGltfBuffer(target, ext.count, ext.byteStride, source, ext.mode, ext.filter);
  return Buffer.from(target.buffer);
});

const TYPES = { 5120: ['readInt8', 1, 127], 5121: ['readUInt8', 1, 255], 5122: ['readInt16LE', 2, 32767], 5123: ['readUInt16LE', 2, 65535], 5125: ['readUInt32LE', 4, 1], 5126: ['readFloatLE', 4, 1] };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function read(index) {
  const acc = doc.accessors[index];
  const [fn, size, max] = TYPES[acc.componentType];
  const width = WIDTH[acc.type];
  const stride = doc.bufferViews[acc.bufferView].byteStride || doc.bufferViews[acc.bufferView].extensions?.EXT_meshopt_compression?.byteStride || width * size;
  const buf = views[acc.bufferView];
  return Array.from({ length: acc.count }, (_, i) =>
    Array.from({ length: width }, (_, k) => {
      const v = buf[fn]((acc.byteOffset || 0) + i * stride + k * size);
      return acc.normalized ? Math.max(-1, v / max) : v;
    })
  );
}

const armsMaterial = doc.materials.findIndex((m) => m.name === 'arms');
const node = doc.nodes.find((n) => n.skin !== undefined && doc.meshes[n.mesh].primitives[0].material === armsMaterial);
const prim = doc.meshes[node.mesh].primitives[0];
const skin = doc.skins[node.skin];
const inverses = read(skin.inverseBindMatrices).map((m) => new THREE.Matrix4().fromArray(m));
const joints = skin.joints.map((j) => doc.nodes[j].name);
const bind = inverses.map((m) => m.clone().invert());

// gltfpack stores positions quantized and keeps the dequantization on the mesh node. three binds a
// glTF skin with an identity bind matrix, so the bind space of the skeleton is the quantized space.
// Everything here is written in real units (node transform applied, centimetres); viewmodel.js applies
// the inverse of the same node transform to the new geometry.
const parents = new Map();
doc.nodes.forEach((n, i) => (n.children || []).forEach((c) => parents.set(c, i)));
function world(i) {
  const n = doc.nodes[i];
  const local = new THREE.Matrix4().compose(
    new THREE.Vector3(...(n.translation || [0, 0, 0])),
    new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])),
    new THREE.Vector3(...(n.scale || [1, 1, 1]))
  );
  return parents.has(i) ? world(parents.get(i)).multiply(local) : local;
}
const dequant = world(doc.nodes.indexOf(node));

const positions = read(prim.attributes.POSITION);
const jointIds = read(prim.attributes.JOINTS_0);
const weights = read(prim.attributes.WEIGHTS_0);
const indices = read(prim.indices).map((v) => v[0]);
const v3 = new THREE.Vector3();
const verts = positions.map((p) => v3.fromArray(p).applyMatrix4(dequant).toArray());

writeFileSync(
  out,
  JSON.stringify({
    joints,
    bindPositions: bind.map((m) => new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(dequant).toArray()),
    verts,
    weights: weights.map((w, i) => w.map((x, k) => [jointIds[i][k], x]).filter(([, x]) => x > 0)),
    indices,
  })
);
console.log(`wrote ${out}: ${joints.length} joints, ${verts.length} verts, ${indices.length / 3} tris`);
