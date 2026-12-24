/**
 * Surface wear for the Scrubber Halls: scorch, oil, scuffs and rust runs laid on floors and walls as flat
 * quads. One small canvas atlas and one draw call per era, lit and shadowed like the surface underneath.
 */
import * as THREE from 'three';

const CELL = 256;
/** Atlas cells, as [column, row] from the top left. */
const CELLS = Object.freeze({ scorch: [0, 0], oil: [1, 0], scuff: [0, 1], rust: [1, 1] });

function paintAtlas(rand) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CELL * 2;
  const g = canvas.getContext('2d');
  const cell = ([cx, cy], draw) => {
    g.save();
    g.beginPath();
    g.rect(cx * CELL, cy * CELL, CELL, CELL);
    g.clip();
    g.translate(cx * CELL, cy * CELL);
    draw();
    g.restore();
  };
  const blot = (x, y, r, rgb, a) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${rgb}, ${a})`);
    grad.addColorStop(0.55, `rgba(${rgb}, ${a * 0.45})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const mid = CELL / 2;
  // A burn: soot packed in the middle, thrown out in uneven tongues.
  cell(CELLS.scorch, () => {
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * rand() * 78;
      blot(mid + Math.cos(a) * d, mid + Math.sin(a) * d, 16 + rand() * 26, '12, 10, 9', 0.3);
    }
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2;
      for (let k = 0; k < 6; k++) blot(mid + Math.cos(a) * (46 + k * 11), mid + Math.sin(a) * (46 + k * 11), 9 - k, '16, 13, 11', 0.26 - k * 0.035);
    }
  });
  // Oil and mineral drips: a few hard edged pools with a pale tide line.
  cell(CELLS.oil, () => {
    for (let i = 0; i < 9; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * 62;
      const r = 14 + rand() * 30;
      const [x, y] = [mid + Math.cos(a) * d, mid + Math.sin(a) * d];
      g.beginPath();
      g.ellipse(x, y, r, r * (0.6 + rand() * 0.4), rand() * 3, 0, Math.PI * 2);
      g.fillStyle = 'rgba(14, 13, 12, 0.42)';
      g.fill();
      g.strokeStyle = 'rgba(120, 108, 90, 0.16)';
      g.lineWidth = 3;
      g.stroke();
    }
  });
  // Boots and dragged crates: bundles of thin strokes along one direction.
  cell(CELLS.scuff, () => {
    g.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const y = 40 + rand() * (CELL - 80);
      const x = 24 + rand() * 90;
      const len = 30 + rand() * 90;
      g.strokeStyle = rand() < 0.35 ? `rgba(196, 190, 178, ${0.1 + rand() * 0.16})` : `rgba(20, 18, 16, ${0.14 + rand() * 0.26})`;
      g.lineWidth = 1 + rand() * 3.4;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + len / 2, y + (rand() - 0.5) * 14, Math.min(CELL - 20, x + len), y + (rand() - 0.5) * 20);
      g.stroke();
    }
  });
  // Rust runs: strong under the fixing at the top, thinning as they fall.
  cell(CELLS.rust, () => {
    for (let i = 0; i < 24; i++) {
      const x = 26 + rand() * (CELL - 52);
      const len = 70 + rand() * 160;
      const w = 3 + rand() * 9;
      const grad = g.createLinearGradient(0, 8, 0, 8 + len);
      const rgb = rand() < 0.5 ? '96, 44, 18' : '54, 30, 18';
      grad.addColorStop(0, `rgba(${rgb}, 0)`);
      grad.addColorStop(0.08, `rgba(${rgb}, ${0.3 + rand() * 0.3})`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      g.fillStyle = grad;
      g.fillRect(x - w / 2, 8, w, len);
      g.fillRect(x - w / 5, 8, w / 2.5, len);
    }
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * marks: { kind, x, y, z, w, h, turn = 0, wall = null }. A floor mark lies at y; a wall mark hangs from its
 * centre with `wall` as the outward normal [x, z]. `layerOf` splits them into one mesh per era.
 */
export function createWear(marksByLayer, rand) {
  const map = paintAtlas(rand);
  const material = new THREE.MeshStandardMaterial({
    map, transparent: true, depthWrite: false, roughness: 0.78, metalness: 0, envMapIntensity: 0.5,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const n = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const meshes = marksByLayer.map(([layer, marks]) => {
    const pos = [];
    const nrm = [];
    const uv = [];
    for (const m of marks) {
      if (m.wall) {
        n.set(m.wall[0], 0, m.wall[1]);
        v.set(0, 1, 0);
        u.crossVectors(v, n);
      } else {
        const a = m.turn ?? 0;
        n.set(0, 1, 0);
        u.set(Math.cos(a), 0, Math.sin(a));
        v.crossVectors(n, u);
      }
      const [cx, cy] = CELLS[m.kind];
      for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
        const du = (s - 0.5) * m.w;
        const dv = (t - 0.5) * m.h;
        pos.push(m.x + u.x * du + v.x * dv, m.y + u.y * du + v.y * dv, m.z + u.z * du + v.z * dv);
        nrm.push(n.x, n.y, n.z);
        uv.push((cx + s) / 2, 1 - (cy + 1 - t) / 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `scrubber-wear-L${layer}`;
    mesh.layers.set(layer);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    return mesh;
  });
  return {
    meshes,
    dispose() {
      for (const mesh of meshes) mesh.geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
