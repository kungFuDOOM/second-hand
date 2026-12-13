import * as THREE from 'three';

/**
 * Fast, deterministic spatial vertex-clustering LOD builder for indexed BufferGeometries.
 * Preserves vertex colors, smooth area-weighted normals, and UVs while collapsing dense
 * micro-triangles beyond close range or during half-resolution AO depth prepasses.
 */
export function simplifyVertexCluster(source, cellSize = 0.06, { minTriangles = 180 } = {}) {
  if (!source || !source.attributes?.position) return source;
  const posAttr = source.attributes.position;
  const indexAttr = source.index;
  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  if (triCount <= minTriangles || cellSize <= 0) return source;

  const normAttr = source.attributes.normal || null;
  const colAttr = source.attributes.color || null;
  const uvAttr = source.attributes.uv || null;
  const invCell = 1 / cellSize;

  const vCount = posAttr.count;
  const cellOfVert = new Int32Array(vCount);
  const cellMap = new Map();
  const accumPos = [];
  const accumNorm = normAttr ? [] : null;
  const accumCol = colAttr ? [] : null;
  const accumUv = uvAttr ? [] : null;
  const counts = [];

  for (let i = 0; i < vCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const gx = Math.floor(x * invCell);
    const gy = Math.floor(y * invCell);
    const gz = Math.floor(z * invCell);
    // Pack into a string key (exact for arbitrary coordinates, no 32-bit overflow).
    const key = `${gx},${gy},${gz}`;
    let cid = cellMap.get(key);
    if (cid === undefined) {
      cid = counts.length;
      cellMap.set(key, cid);
      counts.push(0);
      accumPos.push(0, 0, 0);
      if (accumNorm) accumNorm.push(0, 0, 0);
      if (accumCol) accumCol.push(0, 0, 0);
      if (accumUv) accumUv.push(0, 0);
    }
    cellOfVert[i] = cid;
    counts[cid] += 1;
    const c3 = cid * 3;
    accumPos[c3] += x;
    accumPos[c3 + 1] += y;
    accumPos[c3 + 2] += z;
    if (accumNorm) {
      accumNorm[c3] += normAttr.getX(i);
      accumNorm[c3 + 1] += normAttr.getY(i);
      accumNorm[c3 + 2] += normAttr.getZ(i);
    }
    if (accumCol) {
      accumCol[c3] += colAttr.getX(i);
      accumCol[c3 + 1] += colAttr.getY(i);
      accumCol[c3 + 2] += colAttr.getZ(i);
    }
    if (accumUv) {
      const c2 = cid * 2;
      accumUv[c2] += uvAttr.getX(i);
      accumUv[c2 + 1] += uvAttr.getY(i);
    }
  }

  const outIndices = [];
  const usedCells = new Int32Array(counts.length).fill(-1);
  let nextOutVert = 0;

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const c0 = cellOfVert[i0];
    const c1 = cellOfVert[i1];
    const c2 = cellOfVert[i2];
    if (c0 === c1 || c1 === c2 || c2 === c0) continue;

    if (usedCells[c0] === -1) usedCells[c0] = nextOutVert++;
    if (usedCells[c1] === -1) usedCells[c1] = nextOutVert++;
    if (usedCells[c2] === -1) usedCells[c2] = nextOutVert++;
    outIndices.push(usedCells[c0], usedCells[c1], usedCells[c2]);
  }

  // Fallback if cellSize was too coarse and collapsed almost everything.
  if (outIndices.length < 18 || outIndices.length >= triCount * 3 * 0.92) {
    return source;
  }

  const outPos = new Float32Array(nextOutVert * 3);
  const outNorm = accumNorm ? new Float32Array(nextOutVert * 3) : null;
  const outCol = accumCol ? new Float32Array(nextOutVert * 3) : null;
  const outUv = accumUv ? new Float32Array(nextOutVert * 2) : null;

  for (let cid = 0; cid < counts.length; cid++) {
    const vid = usedCells[cid];
    if (vid === -1) continue;
    const invN = 1 / counts[cid];
    const c3 = cid * 3;
    const v3 = vid * 3;
    outPos[v3] = accumPos[c3] * invN;
    outPos[v3 + 1] = accumPos[c3 + 1] * invN;
    outPos[v3 + 2] = accumPos[c3 + 2] * invN;

    if (outNorm) {
      const nx = accumNorm[c3];
      const ny = accumNorm[c3 + 1];
      const nz = accumNorm[c3 + 2];
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-6) {
        outNorm[v3] = nx / len;
        outNorm[v3 + 1] = ny / len;
        outNorm[v3 + 2] = nz / len;
      } else {
        outNorm[v3] = 0;
        outNorm[v3 + 1] = 1;
        outNorm[v3 + 2] = 0;
      }
    }
    if (outCol) {
      outCol[v3] = accumCol[c3] * invN;
      outCol[v3 + 1] = accumCol[c3 + 1] * invN;
      outCol[v3 + 2] = accumCol[c3 + 2] * invN;
    }
    if (outUv) {
      const c2 = cid * 2;
      const v2 = vid * 2;
      outUv[v2] = accumUv[c2] * invN;
      outUv[v2 + 1] = accumUv[c2 + 1] * invN;
    }
  }

  const lod = new THREE.BufferGeometry();
  lod.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  if (outNorm) lod.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  if (outCol) lod.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
  if (outUv) lod.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  lod.setIndex(nextOutVert > 65535 ? new THREE.Uint32BufferAttribute(outIndices, 1) : new THREE.Uint16BufferAttribute(outIndices, 1));
  if (!outNorm) lod.computeVertexNormals();
  lod.computeBoundingBox();
  lod.computeBoundingSphere();
  return lod;
}

const _lodSize = new THREE.Vector3();

/**
 * Generates a silhouette-preserving LOD geometry scaled automatically to the mesh bounding box.
 */
export function buildAutoLod(source, { cellFraction = 0.034, minTriangles = 240 } = {}) {
  if (!source || !source.attributes?.position) return source;
  const triCount = source.index
    ? Math.floor(source.index.count / 3)
    : Math.floor(source.attributes.position.count / 3);
  if (triCount <= minTriangles) return source;
  if (!source.boundingBox) source.computeBoundingBox();
  source.boundingBox.getSize(_lodSize);
  const maxDim = Math.max(_lodSize.x, _lodSize.y, _lodSize.z, 0.01);
  return simplifyVertexCluster(source, maxDim * cellFraction, { minTriangles });
}

