/**
 * Palette of level 7: level 6's sheets with colours of their own, Merrow's plaster and planks for 2411, and what nobody
 * had yet (sealant, the live joints, the core). Same key and options in the PBR patch, same program.
 */
import * as THREE from 'three';
import { enhanceWorldPbr } from '../../render/pbrDetail.js';
import { seededRandom } from '../scrubber/scrubberLevel.js';
import { createTransitMaterials } from '../transit/materials.js';

/** What the core looks like inside: hot threads running round a darker body. Tiles in x. */
function coreSheet() {
  const [w, h] = [256, 256];
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: w, height: h });
  const g = canvas.getContext('2d');
  const rand = seededRandom(80808);
  g.fillStyle = '#3a1404';
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const y = rand() * h;
    const amp = 5 + rand() * 16;
    const turns = 1 + Math.floor(rand() * 3);
    const phase = rand() * 6.28;
    for (const [width, color] of [[9, 'rgba(255,90,14,0.1)'], [3.4, 'rgba(255,140,40,0.24)'], [1.1, 'rgba(255,226,170,0.75)']]) {
      g.beginPath();
      for (let x = 0; x <= w; x += 4) g.lineTo(x, y + amp * Math.sin((x / w) * 6.2832 * turns + phase));
      Object.assign(g, { strokeStyle: color, lineWidth: width });
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function createBulwarkMaterials(shared, timeUniform, { low = false } = {}) {
  const base = createTransitMaterials(shared, timeUniform, { low });
  const m = base.own;
  const tint = (mat, color, params = {}) => {
    mat.color.set(color);
    return Object.assign(mat, params);
  };
  // Merrow's own sheets, loaded with the kit: nothing more to download.
  const borrowed = [];
  const borrow = (from, key, color, normal, pbr) => {
    const src = shared[from];
    const mat = new THREE.MeshStandardMaterial({ color, map: src.map, normalMap: src.normalMap, normalScale: new THREE.Vector2(normal, normal), roughnessMap: src.roughnessMap, roughness: 0.95, metalness: 0 });
    enhanceWorldPbr(mat, { key, ...pbr });
    borrowed.push([mat, src]);
    return mat;
  };
  const PLASTER = { macroScale: 0.2, macroColorAmp: 0.16, macroRoughAmp: 0.1, grimeHeight: 1.1, grimeStrength: 0.35, stains: 0.35 };
  const PLANKS = { macroScale: 0.5, macroColorAmp: 0.2, macroRoughAmp: 0.12 };
  const sheet = coreSheet();
  const mine = {
    foam: borrow('paintedPlaster', 'l7-plaster', '#b3a67e', 1.7, PLASTER),
    jointGlow: new THREE.MeshStandardMaterial({ color: '#3a0f02', emissive: '#ff3300', emissiveIntensity: 1.2, roughness: 0.4 }),
    coreGlow: new THREE.MeshStandardMaterial({ color: '#1c0a03', emissive: '#ff9a4a', emissiveMap: sheet, emissiveIntensity: 2, roughness: 0.3 }),
    edgeLight: new THREE.MeshStandardMaterial({ color: '#2a1606', emissive: '#ff9a3c', emissiveIntensity: 1.5, roughness: 0.4 }), // its outline in the dark
    stucco: borrow('paintedPlaster', 'l7-plaster', '#d3bd98', 1.1, PLASTER),
    stuccoRose: borrow('paintedPlaster', 'l7-plaster', '#bf8d74', 1.1, PLASTER),
    stuccoBlue: borrow('paintedPlaster', 'l7-plaster', '#8fa2a8', 1.1, PLASTER),
    tankGlow: new THREE.MeshStandardMaterial({ color: '#d8c48a', emissive: '#e8b860', emissiveIntensity: 0.9, roughness: 0.25 }),
    canvasRed: new THREE.MeshStandardMaterial({ color: '#a83826', roughness: 0.92, side: THREE.DoubleSide }),
    canvasCream: new THREE.MeshStandardMaterial({ color: '#d9c79c', roughness: 0.92, side: THREE.DoubleSide }),
    canvasBlue: new THREE.MeshStandardMaterial({ color: '#3d5f7c', roughness: 0.92, side: THREE.DoubleSide }),
    timber: borrow('warmWood', 'l7-planks', '#a08468', 1.2, PLANKS),
    timberDark: borrow('warmWood', 'l7-planks', '#5e4a3a', 1.2, PLANKS),
    cloth: new THREE.MeshStandardMaterial({ color: '#8c4f3a', roughness: 0.95, side: THREE.DoubleSide }),
    soil: new THREE.MeshStandardMaterial({ color: '#2b241d', roughness: 1 }),
  };
  const own = {
    ...m,
    ...mine,
    hullPlate: tint(m.girderRed, '#c9cdc3', { envMapIntensity: 1.4, metalness: 0.4 }), // the Bulwark's armour, riveted
    hullDark: tint(m.girderDark, '#7b8589', { envMapIntensity: 1.3, metalness: 0.4 }),
    legSteel: tint(m.frameSteel, '#a3adb2', { metalness: 0.5 }),
    hazardOrange: tint(m.craneRust, '#e0591c'), // shutterRed and craneRust are the same sheet: this level has no use for the red
    commons: tint(m.spineDeck, '#8d9292'),
    blockWall: tint(m.spineWall, '#878b8c'),
    blockDark: tint(m.spineDark, '#61666a'),
  };
  return {
    own,
    syncTextures() {
      base.syncTextures();
      for (const [mat, src] of borrowed) {
        if (mat.map === src.map) continue;
        Object.assign(mat, { map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap });
      }
    },
    dispose() {
      base.dispose();
      sheet.dispose();
      for (const mat of Object.values(mine)) mat.dispose();
    },
  };
}
