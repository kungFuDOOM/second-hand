/**
 * Writes parts.js: which garment each spot of a soldier atlas belongs to. Not part of the game bundle.
 * Usage: node src/cast/parts.gen.mjs
 *
 * The High meshes still have every garment as its own connected piece, so a piece is named here by its size
 * and place in the rest pose. The Low meshes are welded together but keep the same atlas layout, so the names
 * are stored in atlas space and work for both.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DONORS, MAP_SIZE, PARTS } from './partNames.js';

const REST_SCALE = 99.34090663755474; // bind units to metres, as soldierModel.js measures it
const models = new URL('../../public/assets/models/', import.meta.url);
await MeshoptDecoder.ready;

function openGlb(file) {
  const raw = readFileSync(new URL(file, models));
  const jsonLength = raw.readUInt32LE(12);
  const json = JSON.parse(raw.subarray(20, 20 + jsonLength).toString());
  const bin = raw.subarray(28 + jsonLength);
  const views = new Map();
  const view = (i) => {
    if (views.has(i)) return views.get(i);
    const v = json.bufferViews[i];
    const packed = v.extensions?.EXT_meshopt_compression;
    let out;
    if (packed) {
      out = new Uint8Array(packed.count * packed.byteStride);
      MeshoptDecoder.decodeGltfBuffer(out, packed.count, packed.byteStride, bin.subarray(packed.byteOffset ?? 0, (packed.byteOffset ?? 0) + packed.byteLength), packed.mode, packed.filter);
    } else out = new Uint8Array(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
    views.set(i, { bytes: out, stride: packed?.byteStride ?? v.byteStride });
    return views.get(i);
  };
  const read = (i) => {
    const a = json.accessors[i];
    const { bytes, stride } = view(a.bufferView);
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const [name, width, unit] = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] }[a.componentType];
    const data = new DataView(bytes.buffer, bytes.byteOffset);
    const step = stride ?? size * width;
    const out = new Float64Array(a.count * size);
    for (let n = 0; n < a.count; n++) for (let k = 0; k < size; k++) out[n * size + k] = data[name]((a.byteOffset ?? 0) + n * step + k * width, true) / (a.normalized ? unit : 1);
    return out;
  };
  return { json, read };
}

/** Inverse bind matrix of the head bone. */
function headBind({ json, read }) {
  const skin = json.skins[0];
  return new Matrix4().fromArray(read(skin.inverseBindMatrices), skin.joints.findIndex((j) => json.nodes[j].name === 'Head') * 16);
}
const reference = headBind(openGlb('enemy_soldier.glb')).invert();

function pieces(donor) {
  const glb = openGlb(`soldier_${donor}.glb`);
  const toRest = reference.clone().multiply(headBind(glb));
  const prim = glb.json.meshes.flatMap((m) => m.primitives).find((p) => glb.json.materials[p.material].pbrMetallicRoughness?.baseColorTexture);
  const position = glb.read(prim.attributes.POSITION);
  const uv = glb.read(prim.attributes.TEXCOORD_0);
  const index = glb.read(prim.indices);
  const offset = glb.json.materials[prim.material].pbrMetallicRoughness.baseColorTexture.extensions?.KHR_texture_transform;
  const count = position.length / 3;
  const rest = new Float64Array(count * 3);
  const p = new Vector3();
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const seen = new Map();
  for (let i = 0; i < count; i++) {
    p.fromArray(position, i * 3).applyMatrix4(toRest).multiplyScalar(REST_SCALE);
    rest.set([p.x, p.z, -p.y], i * 3);
    if (offset) {
      uv[i * 2] = uv[i * 2] * offset.scale[0] + offset.offset[0];
      uv[i * 2 + 1] = uv[i * 2 + 1] * offset.scale[1] + offset.offset[1];
    }
    const key = [0, 1, 2].map((k) => Math.round(rest[i * 3 + k] * 20000)).join();
    if (seen.has(key)) parent[find(i)] = find(seen.get(key));
    else seen.set(key, i);
  }
  for (let i = 0; i < index.length; i += 3) for (const k of [1, 2]) parent[find(index[i + k])] = find(index[i]);
  const groups = new Map();
  for (let i = 0; i < count; i++) {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, { n: 0, lo: [9, 9, 9], hi: [-9, -9, -9], head: 0 });
    const g = groups.get(root);
    g.n += 1;
    if (uv[i * 2] > 0.5) g.head += 1;
    for (let k = 0; k < 3; k++) {
      g.lo[k] = Math.min(g.lo[k], rest[i * 3 + k]);
      g.hi[k] = Math.max(g.hi[k], rest[i * 3 + k]);
    }
  }
  return { uv, index, find, groups };
}

const rows = [];
for (const [donor, rules] of Object.entries(DONORS)) {
  const { uv, index, find, groups } = pieces(donor);
  const used = {};
  for (const g of groups.values()) {
    const [x0, h0, f0] = g.lo;
    const [x1, h1, f1] = g.hi;
    const piece = { n: g.n, x0, x1, h0, h1, f0, f1, out: Math.min(Math.abs(x0), Math.abs(x1)), wide: x1 - x0 };
    g.label = g.head > g.n / 2 ? 0 : PARTS.indexOf(rules.find(([, test]) => test(piece))?.[0] ?? 'none');
    if (g.head <= g.n / 2) used[PARTS[g.label]] = (used[PARTS[g.label]] ?? 0) + 1;
  }
  console.log(donor, used);
  // The body half of the atlas, a few samples per cell, the most seen label wins.
  const votes = new Map();
  const vote = (x, y, label) => {
    const cell = y * MAP_SIZE + x;
    if (!votes.has(cell)) votes.set(cell, new Map());
    const v = votes.get(cell);
    v.set(label, (v.get(label) ?? 0) + 1);
  };
  const fine = MAP_SIZE * 4;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]].map((v) => [uv[v * 2] * 2 * fine, uv[v * 2 + 1] * fine]);
    if (a[0] > fine) continue;
    const { label } = groups.get(find(index[i]));
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    const put = (x, y) => vote(Math.min(MAP_SIZE - 1, Math.max(0, Math.floor(x / 4))), Math.min(MAP_SIZE - 1, Math.max(0, Math.floor(y / 4))), label);
    put((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) {
      for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const u = ((px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1])) / area;
        const v = ((b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1])) / area;
        if (u >= 0 && v >= 0 && u + v <= 1) put(px, py);
      }
    }
  }
  // Runs of one label: a letter and a base 36 length. Cells nobody uses carry on with the run before them.
  let text = '';
  let last = 0;
  let run = 0;
  const flush = () => (text += String.fromCharCode(65 + last) + (run > 1 ? run.toString(36) : ''));
  for (let cell = 0; cell < MAP_SIZE * MAP_SIZE; cell++) {
    const v = votes.get(cell);
    const label = v ? [...v].sort((p, q) => q[1] - p[1])[0][0] : last;
    if (label !== last) {
      if (run) flush();
      last = label;
      run = 0;
    }
    run += 1;
  }
  flush();
  // Letters are upper case and numbers lower case, so the string needs no separators.
  rows.push(`  ${donor}: '${text}',`);
  console.log(donor, text.length, 'characters');
}
writeFileSync(new URL('./parts.js', import.meta.url), `/** Generated by parts.gen.mjs. Runs of garment labels over the body half of each atlas. */\nexport const PART_RUNS = {\n${rows.join('\n')}\n};\n`);
