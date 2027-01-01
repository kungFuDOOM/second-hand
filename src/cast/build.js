/**
 * Dresses one person from the shipped soldier meshes: garments picked by name and dyed (partNames.js), a face
 * repainted and reshaped (face.js), hair and gear added as shells. One skinned mesh on the soldiers' skeleton,
 * so every clip and pose works, in two or three draws. Works on either quality tier.
 *
 * Rest pose metres everywhere: x toward the person's left, h up, f forward, the arms level along x.
 */
import * as THREE from 'three';
import { addCharacterFill } from '../combat/soldierModel.js';
import { SOLDIER_LOOK_PROFILES } from '../combat/armoredSoldier.js';
import { createSink } from '../combat/heavyArmor.js';
import { MAP_SIZE, PARTS } from './partNames.js';
import { PART_RUNS } from './parts.js';
import { paintFace, shapeHead } from './face.js';

/** Connected pieces of a mesh: one id per vertex, vertices in the same spot joined. */
function piecesOf(geometry, group) {
  const { position } = geometry.attributes;
  const { index } = geometry;
  const parent = Int32Array.from({ length: position.count }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const seen = new Map();
  for (let i = 0; i < position.count; i++) {
    const key = `${Math.round(position.getX(i) * 2e6)},${Math.round(position.getY(i) * 2e6)},${Math.round(position.getZ(i) * 2e6)}`;
    if (seen.has(key)) parent[find(i)] = find(seen.get(key));
    else seen.set(key, i);
  }
  for (let i = group.start; i < group.start + group.count; i += 3) {
    const a = index.getX(i);
    for (const k of [1, 2]) parent[find(index.getX(i + k))] = find(a);
  }
  return find;
}

const maps = new Map();
/** Garment index per atlas cell. */
function partMap(donor) {
  if (!maps.has(donor)) {
    const cells = new Uint8Array(MAP_SIZE * MAP_SIZE);
    let at = 0;
    for (const [, letter, run] of PART_RUNS[donor].matchAll(/([A-Z])([0-9a-z]*)/g)) {
      const n = run ? parseInt(run, 36) : 1;
      cells.fill(letter.charCodeAt(0) - 65, at, (at += n));
    }
    maps.set(donor, cells);
  }
  return maps.get(donor);
}

const cellReader = (cells) => (u, v) => cells[Math.min(MAP_SIZE - 1, Math.floor(v * MAP_SIZE)) * MAP_SIZE + Math.min(MAP_SIZE - 1, Math.floor(u * 2 * MAP_SIZE))];

const BODY = PARTS.indexOf('body');
const labelled = new WeakMap();
/** Which garment each triangle of a donor belongs to, as an index into PARTS, -1 for a crumb on the body. Worked out once per mesh. */
function labelsOf(geometry, group0, cells, isLow) {
  if (labelled.has(geometry)) return labelled.get(geometry);
  const { index } = geometry;
  const { uv } = geometry.attributes;
  const cellAt = cellReader(cells);
  const guess = (tri) => {
    let [u, v] = [0, 0];
    for (const t of tri) {
      u += uv.getX(t) / 3;
      v += uv.getY(t) / 3;
    }
    if (u > 0.5) return 0;
    // A cell on the seam between two garments: ask the corners.
    const corners = tri.map((t) => cellAt((uv.getX(t) * 2 + u) / 3, (uv.getY(t) * 2 + v) / 3));
    if (corners[0] === corners[1] || corners[0] === corners[2]) return corners[0];
    return corners[1] === corners[2] ? corners[1] : cellAt(u, v);
  };
  // High: every garment is its own piece, so each piece goes by its majority. Low: the garments are welded
  // together, so triangles go one by one, and crumbs left between two garments are dropped.
  const find = piecesOf(geometry, group0);
  const votes = new Map();
  const first = new Map();
  for (let i = group0.start; i < group0.start + group0.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const part = guess(tri);
    first.set(tri[0] * 1e6 + tri[1], part);
    const key = isLow ? find(tri[0]) * 32 + part : find(tri[0]);
    if (!votes.has(key)) votes.set(key, new Map());
    votes.get(key).set(part, (votes.get(key).get(part) ?? 0) + 1);
  }
  const winner = new Map([...votes].map(([key, v]) => [key, [...v].sort((p, q) => q[1] - p[1])[0]]));
  const partOf = (tri) => {
    const part = isLow ? first.get(tri[0] * 1e6 + tri[1]) : winner.get(find(tri[0]))[0];
    const piece = find(tri[0]) * 32;
    if (!isLow || winner.get(piece + part)[1] >= 5) return part;
    return (winner.get(piece + BODY)?.[1] ?? 0) >= 40 ? -1 : 0;
  };
  labelled.set(geometry, partOf);
  return partOf;
}

const linear = new THREE.Color();
export const dye = (hex) => linear.set(hex).toArray();
const luma = (r, g, b) => 0.3 * r + 0.6 * g + 0.1 * b;
const toLinear = Float32Array.from({ length: 256 }, (_, i) => linear.setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r);

const atlases = new WeakMap();
/** A small readable copy of an atlas. */
function readAtlas(texture) {
  if (!atlases.has(texture)) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size * 2;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(texture.image, 0, 0, size * 2, size);
    const { data } = ctx.getImageData(0, 0, size * 2, size);
    atlases.set(texture, (u, v) => {
      const i = (Math.min(size - 1, Math.floor(v * size)) * size * 2 + Math.min(size * 2 - 1, Math.floor(u * size * 2))) * 4;
      return luma(toLinear[data[i]], toLinear[data[i + 1]], toLinear[data[i + 2]]);
    });
  }
  return atlases.get(texture);
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _t = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Moves a point and its normal through `field(p)`, which changes p in place. */
export function bend(field, p, n) {
  const e = 4e-4;
  _t.set(-n.y, n.x, 0);
  if (_t.lengthSq() < 0.01) _t.set(0, -n.z, n.y);
  _t.normalize();
  _s.crossVectors(n, _t);
  _a.copy(p).addScaledVector(_t, e);
  _b.copy(p).addScaledVector(_s, e);
  field(p);
  field(_a);
  field(_b);
  _n.crossVectors(_a.sub(p), _b.sub(p));
  if (_n.lengthSq() > 1e-16) n.copy(_n.normalize());
}

/** Plain vertex lists of the mesh being built, in rest metres. */
function createBody() {
  return { pos: [], nor: [], uv: [], joint: [], weight: [], tint: [], part: [], groups: [], idx: [] };
}

/** Copies triangles of `source` into `out`. `label(tri)` gives a part name or null, `paint` its [r, g, b, reference]. */
function copyTriangles(out, source, group, scale, label, paint, field) {
  const { position, normal, uv, skinIndex, skinWeight } = source.attributes;
  const index = source.index;
  const kept = new Map();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = group.start; i < group.start + group.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const part = label(tri);
    if (!part) continue;
    for (const v of tri) {
      const key = `${part}${v}`;
      let at = kept.get(key);
      if (at === undefined) {
        at = out.pos.length / 3;
        kept.set(key, at);
        p.set(position.getX(v) * scale, position.getZ(v) * scale, -position.getY(v) * scale);
        n.set(normal.getX(v), normal.getZ(v), -normal.getY(v)).normalize();
        bend((q) => field(q, part), p, n);
        out.pos.push(p.x, p.y, p.z);
        out.nor.push(n.x, n.y, n.z);
        out.uv.push(uv.getX(v), uv.getY(v));
        for (let k = 0; k < 4; k++) {
          out.joint.push(skinIndex.getComponent(v, k));
          out.weight.push(skinWeight.getComponent(v, k));
        }
        out.tint.push(...paint(part));
        out.part.push(part);
      }
      out.idx.push(at);
    }
  }
}

/** Weights for vertices from `first` on, taken from the nearest garments below `limit`. */
function followBody(out, first, last, limit) {
  const near = [];
  for (let i = first; i < last; i++) {
    const [x, h, f] = [out.pos[i * 3], out.pos[i * 3 + 1], out.pos[i * 3 + 2]];
    near.length = 0;
    for (let j = 0; j < limit; j++) {
      const d = (out.pos[j * 3] - x) ** 2 + (out.pos[j * 3 + 1] - h) ** 2 + (out.pos[j * 3 + 2] - f) ** 2;
      if (near.length < 6 || d < near[5][0]) {
        near.push([d, j]);
        near.sort((a, b) => a[0] - b[0]);
        near.length = Math.min(near.length, 6);
      }
    }
    const sum = new Map();
    for (const [d, j] of near) {
      for (let k = 0; k < 4; k++) {
        const w = out.weight[j * 4 + k] / (d + 4e-4);
        if (w > 0) sum.set(out.joint[j * 4 + k], (sum.get(out.joint[j * 4 + k]) ?? 0) + w);
      }
    }
    const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = best.reduce((t, [, w]) => t + w, 0);
    for (let k = 0; k < 4; k++) {
      out.joint[i * 4 + k] = best[k]?.[0] ?? 0;
      out.weight[i * 4 + k] = (best[k]?.[1] ?? 0) / total;
    }
  }
}

const boneNames = new WeakMap();
const boneIndex = (asset, name) => {
  const { bones } = asset.mesh.skeleton;
  if (!boneNames.has(bones)) boneNames.set(bones, new Map(bones.map((b, i) => [b.name, i])));
  return boneNames.get(bones).get(name);
};

function addSink(out, asset, sink, tint) {
  const first = out.pos.length / 3;
  out.pos.push(...sink.pos);
  out.nor.push(...sink.nor);
  out.uv.push(...sink.uv);
  sink.bone.forEach((name, i) => {
    const [hang, w] = sink.hang[i] ?? ['Root', 0];
    out.joint.push(boneIndex(asset, name), boneIndex(asset, hang), 0, 0);
    out.weight.push(1 - w, w, 0, 0);
    out.tint.push(...tint);
  });
  for (const i of sink.idx) out.idx.push(first + i);
  return first;
}

/** Where the left eyeball turns; the right one mirrors it. */
function eyeCentre(out) {
  const lo = new THREE.Vector3(9, 9, 9);
  const hi = lo.clone().negate();
  for (let i = 0; i < out.uv.length; i += 2) {
    if (out.uv[i] < 0.5 || Math.hypot(out.uv[i] * 2 - 1.18, out.uv[i + 1] - 0.21) > 0.178) continue;
    _a.fromArray(out.pos, (i / 2) * 3);
    if (_a.x < 0) continue;
    lo.min(_a);
    hi.max(_a);
  }
  return lo.add(hi).multiplyScalar(0.5);
}

/** Dyed cloth: the atlas keeps its folds, wear and seams, the colour comes from the vertices. */
function dressMaterial(donor, isLow, look, restScale) {
  const material = donor.clone();
  material.name = 'cast-dress';
  material.emissiveMap = null;
  material.emissive.setScalar(0);
  material.roughness = look.roughness ?? 1;
  material.aoMapIntensity = 0.55; // the bake still holds the shade of plates that are gone
  addCharacterFill(material, isLow, look.profile, restScale);
  const fill = material.onBeforeCompile;
  material.customProgramCacheKey = () => `sh-cast-dress-${isLow ? 'low' : 'high'}`;
  material.onBeforeCompile = (shader, renderer) => {
    fill(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aTint; varying vec4 vTint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = aTint;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vTint;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float cGrey = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
        diffuseColor.rgb = vTint.rgb * clamp(pow(max(cGrey, 1e-4) / vTint.a, 0.34), 0.66, 1.45);`)
      // The atlas pair is split here: there is no head in this half.
      .replaceAll('step(0.5, vMapUv.x)', '0.0');
  };
  return material;
}

/** Skin, eyes and hair. `userData.gaze` turns the eyeballs: x to the person's left, y up, radians. */
function faceMaterial(donor, isLow, look, restScale, map, eyes) {
  const material = donor.clone();
  material.name = 'cast-face';
  material.map = map;
  material.emissiveMap = null;
  material.emissive.setScalar(0);
  material.normalScale.multiplyScalar(look.relief ?? 0.6);
  addCharacterFill(material, isLow, look.profile, restScale);
  const fill = material.onBeforeCompile;
  const gaze = { value: new THREE.Vector2() };
  const centre = { value: eyes.clone().divideScalar(restScale) };
  material.userData = { gaze: gaze.value };
  material.customProgramCacheKey = () => `sh-cast-face-${isLow ? 'low' : 'high'}`;
  material.onBeforeCompile = (shader, renderer) => {
    fill(shader, renderer);
    shader.uniforms.shHasHead = { value: 1 };
    shader.uniforms.cGaze = gaze;
    shader.uniforms.cEyes = centre;
    // The painted map holds the head alone; the other maps are the donor's, two to one.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 cGaze; uniform vec3 cEyes;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (distance(vec2(uv.x * 2.0 - 1.0, uv.y), vec2(0.18, 0.21)) < 0.18) {
          vec3 cAt = vec3(sign(position.x) * cEyes.x, -cEyes.z, cEyes.y);
          vec3 cArm = transformed - cAt;
          vec2 cS = sin(cGaze), cC = cos(cGaze);
          cArm.yz = vec2(cC.y * cArm.y + cS.y * cArm.z, -cS.y * cArm.y + cC.y * cArm.z);
          cArm.xy = vec2(cC.x * cArm.x - cS.x * cArm.y, cS.x * cArm.x + cC.x * cArm.y);
          transformed = cAt + cArm;
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replaceAll('step(0.5, vMapUv.x)', '1.0')
      .replaceAll('vMapUv.x * 2.0 - 1.0', 'vMapUv.x')
      // Locks added to the head: the donor's maps are empty where they are painted.
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        bool cLock = vMapUv.x > 0.74 && vMapUv.y < 0.2;
        if (cLock) { roughnessFactor = 0.62; metalnessFactor = 0.0; }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (cLock) normal = nonPerturbedNormal;');
  };
  return material;
}

const CALM = SOLDIER_LOOK_PROFILES.asf;
/** Surface settings for people who are not soldiers: no plate, no markings, little dirt. */
const profileOf = ({ wear = 0.25, dirt = 0.2, rim = 0.2 } = {}) => ({
  ...CALM,
  rimStrengthHigh: rim,
  rimStrengthLow: rim * 0.75,
  surface: { ...CALM.surface, wear, dirt, bands: 0, armored: 0, plateTint: [1, 1, 1], optic: [0, 0, 0], dirtColor: [0.07, 0.06, 0.045] },
});

/**
 * spec: { body, face: { donor, ... } (face.js), wear: { part: '#colour' }, shape(p, part), gear(api), profile }.
 * `faceSize` is the width of the painted face map. `textures` takes the colours from the other tier.
 */
export function buildPerson(asset, tier, spec, { textures = tier, faceSize = textures === 'Low' ? 512 : 1024 } = {}) {
  const set = asset.tiers[tier];
  const isLow = tier === 'Low';
  const lowSkin = textures === 'Low';
  const scale = asset.rig.restScale;
  const donor = set[spec.body];
  const head = set[spec.face.donor];
  const donorSkin = [asset.tiers[textures][spec.body].material].flat()[0];
  const headSkin = [asset.tiers[textures][spec.face.donor].material].flat();
  const cells = partMap(spec.body);
  const { uv, position } = donor.geometry.attributes;
  const out = createBody();
  const cellAt = cellReader(cells);
  const wears = PARTS.map((name) => (spec.wear[name] ? name : null));
  const group0 = donor.geometry.groups[0] ?? { start: 0, count: donor.geometry.index.count };
  const partOf = labelsOf(donor.geometry, group0, cells, isLow);
  const label = (tri) => {
    const part = partOf(tri);
    const name = part < 0 ? null : wears[part];
    const x = Math.abs(position.getX(tri[0])) * scale;
    // Fingertips are crumbs too.
    return (name === 'body' && x > (spec.gloveFrom ?? 0.556)) || (part < 0 && x > 0.62) ? 'hands' : name;
  };
  // What each garment looks like in the atlas on average, so that a dye comes out as the colour asked for.
  const read = readAtlas(donorSkin.map);
  const sums = {};
  for (let i = group0.start; i < group0.start + group0.count; i += 3) {
    const v = donor.geometry.index.getX(i);
    const part = wears[cellAt(uv.getX(v), uv.getY(v))];
    if (!part || uv.getX(v) > 0.5) continue;
    const s = (sums[part] ??= { n: 0, l: 0, uv: null });
    s.n += 1;
    s.l += read(uv.getX(v), uv.getY(v));
    // A spot well inside the garment lends its surface to the gear.
    if (!s.uv && i % 7 === 0) s.uv = [uv.getX(v), uv.getY(v)];
  }
  const colours = Object.fromEntries(Object.entries({ hands: spec.wear.body, ...spec.wear }).map(([part, hex]) => [part, dye(hex)]));
  const shade = (part) => Math.max(0.002, sums[part === 'hands' ? 'body' : part] ? sums[part === 'hands' ? 'body' : part].l / sums[part === 'hands' ? 'body' : part].n : 0.05);
  const paint = (part) => [...colours[part], shade(part)];
  const shape = spec.shape ?? (() => {});
  copyTriangles(out, donor.geometry, group0, scale, label, paint, shape);
  const clothed = out.pos.length / 3;
  if (!spec.gloves) {
    // Bare hands: the donors wear gloves, whose seams and shine would look like stains on skin.
    const at = sums.trousers?.uv ?? Object.values(sums)[0].uv;
    const grey = Math.max(0.002, read(...at));
    for (let i = 0; i < clothed; i++) {
      if (out.part[i] !== 'hands') continue;
      [out.uv[i * 2], out.uv[i * 2 + 1]] = at;
      out.tint[i * 4 + 3] = grey;
    }
  }

  // Gear and extra garments, then the hair, which is painted from the face map.
  const spotOf = (part) => sums[part]?.uv ?? Object.values(sums)[0].uv;
  const hair = [];
  spec.gear?.({
    low: isLow,
    /** add(colour, (sink, patch) => shells, { like: garment that lends its surface, follow: bend with the clothes }). */
    add(colour, make, { like = 'trousers', follow = false } = {}) {
      const sink = createSink();
      const [u, v] = spotOf(like);
      make(sink, [u * 1024, v * 1024, u * 1024 + 1, v * 1024 + 1]);
      const first = addSink(out, asset, sink, [...dye(colour), Math.max(0.002, read(u, v))]);
      if (follow) followBody(out, first, out.pos.length / 3, clothed);
    },
    hair: (make) => hair.push(make),
  });
  out.groups.push([0, out.idx.length]);

  // Head: the donor's, reshaped, with its own map.
  const headUv = head.geometry.attributes.uv;
  const field = shapeHead(spec.face);
  const headGroups = head.geometry.groups.length ? head.geometry.groups : [{ start: 0, count: head.geometry.index.count }];
  let start = out.idx.length;
  const bare = () => [1, 1, 1, 1];
  copyTriangles(out, head.geometry, headGroups[0], scale, (tri) => (headUv.getX(tri[0]) > 0.5 ? 'head' : null), bare, (p) => field(p));
  for (const make of hair) {
    const sink = createSink();
    make(sink, [(0.5 + 0.385) * 1024, 0.03 * 1024, (0.5 + 0.49) * 1024, 0.18 * 1024]);
    addSink(out, asset, sink, [1, 1, 1, 1]);
  }
  out.groups.push([start, out.idx.length - start]);
  if (headGroups[1]) {
    start = out.idx.length;
    copyTriangles(out, head.geometry, headGroups[1], scale, () => 'film', bare, (p) => field(p));
    out.groups.push([start, out.idx.length - start]);
  }

  const geometry = new THREE.BufferGeometry();
  const count = out.pos.length / 3;
  const position3 = new Float32Array(count * 3);
  const normal3 = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    position3.set([out.pos[i * 3] / scale, -out.pos[i * 3 + 2] / scale, out.pos[i * 3 + 1] / scale], i * 3);
    normal3.set([out.nor[i * 3], -out.nor[i * 3 + 2], out.nor[i * 3 + 1]], i * 3);
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(position3, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal3, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.joint, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out.weight, 4));
  geometry.setAttribute('aTint', new THREE.Float32BufferAttribute(out.tint, 4));
  geometry.setIndex(out.idx);
  out.groups.forEach(([from, n], i) => geometry.addGroup(from, n, i));
  geometry.boundingSphere = asset.mesh.boundingSphere.clone();
  geometry.name = `cast-${spec.id}-${tier}`;

  const profile = profileOf(spec.profile);
  const eyes = eyeCentre(out);
  const painted = paintFace(headSkin[0].map, head.geometry, scale, spec.face, faceSize);
  // A normal map only fits the mesh it was baked for.
  const fitted = (skin, name) => {
    if (textures === tier) return skin;
    const own = skin.clone();
    own.normalMap = [set[name].material].flat()[0].normalMap;
    return own;
  };
  const material = [
    dressMaterial(fitted(donorSkin, spec.body), lowSkin, { ...spec.profile, profile }, scale),
    faceMaterial(fitted(headSkin[0], spec.face.donor), lowSkin, { ...spec.face, profile: { ...profile, surface: { ...profile.surface, dirt: 0, wear: 0 } } }, scale, painted, eyes),
  ];
  if (headGroups[1]) material.push(headSkin[1]); // the film over the eyes is everybody's
  return {
    geometry,
    material,
    triangles: out.idx.length / 3,
    dispose() {
      geometry.dispose();
      material[0].dispose();
      material[1].dispose();
      painted.dispose();
    },
  };
}
