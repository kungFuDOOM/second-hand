import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Spatial anchors and triggers for The Sealing, Section 2 (First Shift / THEN Stone Arcade).
// Bridges the S1 NOW sealed bulkhead plane (x = -20.44..-18.20) into Merrow Market Street (x >= -16.2).
export const S2_BOUNDS = Object.freeze({
  minX: -25.4,
  maxX: -16.2,
  minZ: -3.5,
  maxZ: 3.5,
  // Solid NOW barrier span formed by sealing-s1-bulkhead (-20.44..-20.00) + now-west-seal-wall (-20.00..-18.20).
  midWallMinX: -20.44,
  midWallMaxX: -18.2,
  zoneCutoffX: -16.2,
});

export const S2_SPAWNS = Object.freeze({
  // Standing in front of the NOW sealed bulkhead when Shift unlocks (checkpoint 1).
  bulkheadStart: Object.freeze({ x: -22.2, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Mid-wall spot inside THEN open arcade that maps deep inside the solid NOW containment wall (denial spot).
  arcadeMidWall: Object.freeze({ x: -19.3, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Arcade exit onto THEN Merrow Market Street (checkpoint 2).
  marketExit: Object.freeze({ x: -15.4, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // 1280x720 THEN arcade hero view looking through the sunlit stone arches, plants, and lanterns onto the market street.
  screenshotVantage: Object.freeze({ x: -24.3, y: 0.0, z: 0.14, yaw: -1.55, pitch: 0.05 }),
});

export const S2_TRIGGERS = Object.freeze({
  arcadeExitX: -16.2,
});

/**
 * Deterministic PRNG for repeatable arcade shrub, vine, and tree placement.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a single merged BufferGeometry containing three sleek translucent golden
 * chevron markers pointing along +X (East) through the open THEN stone arcade.
 */
function createGuidanceChevronGeometry() {
  const parts = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3(1, 1, 1);

  const offsetsX = [-1.25, 0.0, 1.25];
  const armLen = 0.82;
  const armHeight = 0.036;
  const armWidth = 0.11;
  const wingAngle = 0.80;

  for (let i = 0; i < offsetsX.length; i++) {
    const ox = offsetsX[i];
    const sizeScale = 1.0 - Math.abs(i - 1) * 0.06;

    // Two angled wings meeting at a forward (+X) point, forming a crisp floor chevron pointing into the market.
    for (const side of [-1, 1]) {
      const box = new THREE.BoxGeometry(armLen * sizeScale, armHeight, armWidth * sizeScale);
      const nonIndexed = box.index ? box.toNonIndexed() : box;
      if (nonIndexed !== box) box.dispose();

      // Local +X maps to (cos(ry), 0, -sin(ry)); side=-1 (-Z wing) needs +Z toward tip -> ry = -wingAngle.
      euler.set(0, side * wingAngle, 0, 'YXZ');
      quat.setFromEuler(euler);
      pos.set(ox, 0, side * 0.28 * sizeScale);
      mat4.compose(pos, quat, scale);
      nonIndexed.applyMatrix4(mat4);
      parts.push(nonIndexed);
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

/**
 * Modular levelMerrow extension builder for The Sealing, Section 2:
 * - Opens Merrow's THEN west viaduct portal (removing the invisible west bound and
 *   center bollards in THEN while leaving the NOW sealed bulkhead and west containment
 *   wall 100% solid from x = -20.44 to -18.20).
 * - Builds a sunlit 3-bay THEN 2411 sandstone stone arcade (x = -25.0 to -16.6)
 *   spanning directly across the NOW bulkhead plane with transverse stone arches,
 *   side colonnade arches, open sky pergola rafters, hanging warm lanterns, flanking
 *   stone planters, cascading ivy/vines, and framing autumn trees.
 * - All static geometry merges into levelMerrow's existing GeometryBatcher and single
 *   instanced foliage mesh (0 new runtime lights, minimal draw call growth).
 * - Includes one pre-warmable diegetic golden guidance marker for the first-shift beat.
 */
export function buildThenArcadeSection(ctx) {
  const {
    root,
    batcher,
    addThenSolid,
    LAYER_THEN,
    makeArchSpandrelShape,
    openThenWestPortal,
    addFoliageInstances,
    registerMaterial,
  } = ctx;

  // Open THEN's west portal into Merrow Market Street (NOW wall stays completely sealed).
  openThenWestPortal();

  const rand = mulberry32(24110202);
  const arcadeFoliage = [];

  const greenShrubPalette = [
    new THREE.Color('#3f8232'),
    new THREE.Color('#5aa63c'),
    new THREE.Color('#7bc248'),
    new THREE.Color('#4f9436'),
  ];
  const autumnAccentPalette = [
    new THREE.Color('#d99426'),
    new THREE.Color('#e8b83a'),
    new THREE.Color('#c96828'),
    new THREE.Color('#6ca83a'),
  ];
  const vinePalette = [
    new THREE.Color('#3a7a2e'),
    new THREE.Color('#529a38'),
    new THREE.Color('#70b642'),
    new THREE.Color('#d4982a'),
  ];

  // =========================================================================
  // 1. THEN STONE ARCADE FLOOR INLAY & THRESHOLD BANDS (Layer 1, visual trim)
  // =========================================================================
  // Smooth sandstone arcade runner covering the -20.2..-19.7 cobble seam cleanly (0 z-fighting).
  batcher.addBox(LAYER_THEN, 'thenSidewalk', -20.8, 0.008, 0.0, 9.2, 0.016, 4.9, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.42,
  });
  // Darker sandstone border strips edging the central stone runner.
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', -20.8, 0.013, -2.42, 9.2, 0.026, 0.24, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.48,
  });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', -20.8, 0.013, 2.42, 9.2, 0.026, 0.24, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.48,
  });

  // =========================================================================
  // 2. FOUR PAIRS OF SANDSTONE PIERS + TRANSVERSE & SIDE ARCHES (x = -25.0..-16.6)
  // =========================================================================
  // Piers sit at z = +/-3.15 (inner face z = +/-2.81), leaving 5.62 m clear aisle:
  // wider than the NOW ration corridor (z = -2.2..+2.2) so shifting at the bulkhead
  // never clips a column and always lands cleanly in the sunlit stone arcade.
  const pierXs = [-25.0, -22.2, -19.4, -16.6];
  const pierZ = 3.15;

  const transverseArchShape = makeArchSpandrelShape(6.9, 2.75, 2.58);
  const sideArchShape = makeArchSpandrelShape(2.8, 1.45, 1.08);

  for (let i = 0; i < pierXs.length; i++) {
    const px = pierXs[i];

    // Transverse sandstone paving threshold inlay aligned under each arch.
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', px, 0.014, 0.0, 0.54, 0.028, 5.1, {
      castShadow: false,
      receiveShadow: true,
      boxUvScale: 0.48,
    });

    for (const side of [-1, 1]) {
      const pz = side * pierZ;
      const sideTag = side < 0 ? 'n' : 's';

      // Solid sandstone pier shaft (collisionThen so player bumps columns realistically).
      addThenSolid(
        'sandstone',
        px,
        1.42,
        pz,
        0.68,
        2.84,
        0.68,
        { id: `then-s2-arcade-pier-${i}-${sideTag}`, tag: 'column' },
        { bevel: 0.04, boxUvScale: 0.44 }
      );
      // Molded plinth base and flared sandstone capital.
      batcher.addBox(LAYER_THEN, 'sandstoneTrim', px, 0.22, pz, 0.88, 0.44, 0.88, {
        bevel: 0.035,
        boxUvScale: 0.46,
      });
      batcher.addBox(LAYER_THEN, 'sandstoneTrim', px, 2.76, pz, 0.90, 0.26, 0.90, {
        bevel: 0.035,
        boxUvScale: 0.46,
      });
      // Decorative vertical sandstone pier pilaster flute facing the aisle.
      batcher.addBox(LAYER_THEN, 'sandstoneTrim', px, 1.48, pz - side * 0.34, 0.28, 2.1, 0.08, {
        bevel: 0.015,
      });
    }

    // Grand transverse semicircular stone arch spanning North-South across the arcade aisle.
    // Rotated +PI/2 around Y so local X spans Z (-3.45..+3.45) and extrusion depth runs along +X.
    batcher.addExtrusion(
      LAYER_THEN,
      'sandstone',
      transverseArchShape,
      { depth: 0.56, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 },
      { pos: [px - 0.28, 2.6, 0.0], rot: [0, Math.PI * 0.5, 0], boxUvScale: 0.38 }
    );
    // Carved keystone accent at crown of each transverse arch.
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', px, 5.24, 0.0, 0.66, 0.38, 0.46, {
      bevel: 0.03,
      boxUvScale: 0.48,
    });
    // Upper stone parapet coping across the arch top.
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', px, 5.44, 0.0, 0.72, 0.2, 7.1, {
      bevel: 0.03,
      boxUvScale: 0.42,
    });

    // Warm wrought-iron hanging lantern suspended at the crown of the inner transverse arches.
    if (i === 1 || i === 2) {
      batcher.addCylinder(LAYER_THEN, 'ironWork', px, 4.78, 0.0, 0.025, 0.025, 0.82, 6, {
        castShadow: false,
      });
      batcher.addBox(LAYER_THEN, 'ironWork', px, 4.4, 0.0, 0.38, 0.1, 0.38, {
        bevel: 0.015,
        castShadow: false,
      });
      batcher.addBox(LAYER_THEN, 'ironWork', px, 4.02, 0.0, 0.3, 0.08, 0.3, {
        bevel: 0.015,
        castShadow: false,
      });
      batcher.addBox(LAYER_THEN, 'thenLampGlow', px, 4.21, 0.0, 0.24, 0.32, 0.24, {
        castShadow: false,
        receiveShadow: false,
      });
    } else {
      // Warm iron wall-bracket lanterns on the entrance and market-exit piers.
      for (const side of [-1, 1]) {
        const lz = side * 2.52;
        batcher.addBox(LAYER_THEN, 'ironWork', px, 2.74, side * 2.72, 0.1, 0.08, 0.46, {
          castShadow: false,
        });
        batcher.addBox(LAYER_THEN, 'ironWork', px, 2.94, lz, 0.3, 0.08, 0.3, {
          bevel: 0.015,
          castShadow: false,
        });
        batcher.addBox(LAYER_THEN, 'thenLampGlow', px, 2.72, lz, 0.2, 0.28, 0.2, {
          castShadow: false,
          receiveShadow: false,
        });
      }
    }

    // Side arcade arches & open sunlit pergola rafters between adjacent pier bays.
    if (i < pierXs.length - 1) {
      const nextX = pierXs[i + 1];
      const midX = (px + nextX) * 0.5;
      const baySpan = nextX - px;

      for (const side of [-1, 1]) {
        const sz = side * pierZ;
        batcher.addExtrusion(
          LAYER_THEN,
          'sandstoneTrim',
          sideArchShape,
          { depth: 0.44, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2 },
          { pos: [midX, 2.75, sz - 0.22], boxUvScale: 0.42 }
        );
      }

      // Open weathered-timber pergola rafters spanning overhead (lets golden sky & sunbeams pour through).
      for (let r = 0; r < 3; r++) {
        const rx = px + ((r + 1) / 4) * baySpan;
        batcher.addBox(LAYER_THEN, 'warmWood', rx, 5.14, 0.0, 0.14, 0.18, 6.6, {
          bevel: 0.02,
          boxUvScale: 0.55,
        });
      }
    }
  }

  // Longitudinal sandstone cornices linking all four arches along North & South flanks.
  for (const side of [-1, 1]) {
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', -20.8, 4.26, side * pierZ, 9.2, 0.26, 0.66, {
      bevel: 0.03,
      boxUvScale: 0.42,
    });
    batcher.addBox(LAYER_THEN, 'sandstone', -20.8, 5.06, side * pierZ, 9.1, 0.56, 0.54, {
      bevel: 0.03,
      boxUvScale: 0.4,
    });
  }

  // Low beveled sandstone garden balustrade walls tying the arcade neatly into Merrow's West Viaduct piers
  // at x = -19.2 (bridging z = +/-3.49 to +/-5.0 cleanly so the arcade feels built into the historic wall).
  for (const side of [-1, 1]) {
    const sideTag = side < 0 ? 'n' : 's';
    addThenSolid(
      'sandstone',
      -19.2,
      0.56,
      side * 4.25,
      1.1,
      1.12,
      1.65,
      { id: `then-s2-viaduct-wing-${sideTag}`, tag: 'wall' },
      { bevel: 0.04, boxUvScale: 0.42 }
    );
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', -19.2, 1.18, side * 4.25, 1.24, 0.14, 1.76, {
      bevel: 0.03,
    });
  }

  // =========================================================================
  // 3. LUSH PLANTS, STONE PLANTERS, CASCADING VINES & FRAMING AUTUMN TREES
  // =========================================================================
  // Flanking stone planters in every side bay (tucked at z = +/-3.55, clear of central walk lane).
  const bayMidXs = [-23.6, -20.8, -18.0];
  for (let b = 0; b < bayMidXs.length; b++) {
    const bx = bayMidXs[b];
    for (const side of [-1, 1]) {
      const bz = side * 3.55;
      const sideTag = side < 0 ? 'n' : 's';

      addThenSolid(
        'sandstone',
        bx,
        0.34,
        bz,
        1.78,
        0.68,
        0.92,
        { id: `then-s2-planter-${b}-${sideTag}`, tag: 'prop' },
        { bevel: 0.04, boxUvScale: 0.48 }
      );
      batcher.addBox(LAYER_THEN, 'sandstoneTrim', bx, 0.7, bz, 1.9, 0.1, 1.04, { bevel: 0.025 });
      batcher.addBox(LAYER_THEN, 'planterSoil', bx, 0.67, bz, 1.56, 0.1, 0.72, { castShadow: false });

      // Terracotta-brick potted accent urn resting on the inner corner of the stone planter.
      batcher.addCylinder(LAYER_THEN, 'brick', bx + 0.58, 0.94, bz - side * 0.06, 0.22, 0.16, 0.42, 8, {
        boxUvScale: 0.65,
      });

      // Dense lush green + warm autumn shrub clusters rising from each planter bed.
      for (let s = 0; s < 5; s++) {
        const frac = (s / 4) - 0.5;
        const sc = 0.72 + rand() * 0.34;
        const isAutumnAccent = (b + s) % 4 === 0;
        const pal = isAutumnAccent ? autumnAccentPalette : greenShrubPalette;
        arcadeFoliage.push({
          x: bx + frac * 1.18 + (rand() - 0.5) * 0.18,
          y: 0.98 + rand() * 0.28,
          z: bz - side * (0.14 + rand() * 0.14),
          rx: (rand() - 0.5) * 0.32,
          ry: rand() * Math.PI * 2,
          rz: (rand() - 0.5) * 0.32,
          sx: sc,
          sy: sc * (0.76 + rand() * 0.22),
          sz: sc,
          color: pal[Math.floor(rand() * pal.length)],
        });
      }

      // Cascading vine garlands draping from the upper side-arch spandrels & pergola cornice.
      for (let v = 0; v < 4; v++) {
        const vx = bx + ((v / 3) - 0.5) * 1.85 + (rand() - 0.5) * 0.2;
        const vy = 4.18 + rand() * 0.85;
        const sc = 0.76 + rand() * 0.32;
        arcadeFoliage.push({
          x: vx,
          y: vy,
          z: side * (2.82 + rand() * 0.35),
          rx: (rand() - 0.5) * 0.4,
          ry: rand() * Math.PI * 2,
          rz: (rand() - 0.5) * 0.4,
          sx: sc,
          sy: sc * 0.82,
          sz: sc,
          color: vinePalette[Math.floor(rand() * vinePalette.length)],
        });
      }
    }
  }

  // Market-exit flanking stone flower planters at x = -16.6, z = +/-4.35 welcoming into Merrow street.
  for (const side of [-1, 1]) {
    const mz = side * 4.35;
    const sideTag = side < 0 ? 'n' : 's';
    addThenSolid(
      'sandstone',
      -16.6,
      0.38,
      mz,
      1.35,
      0.76,
      1.35,
      { id: `then-s2-exit-planter-${sideTag}`, tag: 'prop' },
      { bevel: 0.04, boxUvScale: 0.48 }
    );
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', -16.6, 0.78, mz, 1.48, 0.1, 1.48, { bevel: 0.03 });
    batcher.addBox(LAYER_THEN, 'planterSoil', -16.6, 0.75, mz, 1.16, 0.1, 1.16, { castShadow: false });
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2 + rand() * 0.4;
      const sc = 0.82 + rand() * 0.26;
      const pal = s % 2 === 0 ? greenShrubPalette : autumnAccentPalette;
      arcadeFoliage.push({
        x: -16.6 + Math.cos(a) * 0.34,
        y: 1.08 + rand() * 0.22,
        z: mz + Math.sin(a) * 0.34,
        rx: (rand() - 0.5) * 0.3,
        ry: rand() * Math.PI * 2,
        rz: (rand() - 0.5) * 0.3,
        sx: sc,
        sy: sc * 0.84,
        sz: sc,
        color: pal[Math.floor(rand() * pal.length)],
      });
    }
  }

  // Two sunlit ornamental autumn trees flanking the garden entrance to the stone arcade (x = -26.4, z = +/-4.6).
  const arcadeTrees = [
    { x: -26.4, z: -4.6, h: 4.6, gold: true },
    { x: -26.4, z: 4.6, h: 4.4, gold: false },
  ];
  for (let i = 0; i < arcadeTrees.length; i++) {
    const t = arcadeTrees[i];
    const trunkH = t.h * 0.52;
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x, trunkH * 0.5, t.z, 0.13, 0.2, trunkH, 8, {
      boxUvScale: 0.55,
    });
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x + 0.32, trunkH * 0.85, t.z + 0.22, 0.06, 0.11, 1.25, 6, {
      rot: [0.36, 0, -0.48],
      boxUvScale: 0.55,
    });
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x - 0.28, trunkH * 0.82, t.z - 0.2, 0.06, 0.11, 1.2, 6, {
      rot: [-0.34, 0, 0.44],
      boxUvScale: 0.55,
    });

    const pal = t.gold ? autumnAccentPalette : greenShrubPalette;
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + rand() * 0.35;
      const r = 0.25 + rand() * 0.95;
      const sc = 1.35 + rand() * 0.55;
      arcadeFoliage.push({
        x: t.x + Math.cos(a) * r,
        y: trunkH + 0.65 + rand() * 1.35,
        z: t.z + Math.sin(a) * r,
        rx: (rand() - 0.5) * 0.4,
        ry: rand() * Math.PI * 2,
        rz: (rand() - 0.5) * 0.4,
        sx: sc,
        sy: sc * 0.9,
        sz: sc,
        color: pal[Math.floor(rand() * pal.length)],
      });
    }
  }

  // Register all arcade shrubs, vines, and trees into Merrow's single instanced foliage mesh (0 extra draw calls).
  addFoliageInstances(arcadeFoliage);

  // =========================================================================
  // 4. FIRST-SHIFT DIEGETIC GUIDANCE MARKER (1 merged mesh, warmed at boot)
  // =========================================================================
  const guidanceMat = registerMaterial(
    'thenArcadeGuidance',
    new THREE.MeshStandardMaterial({
      color: '#ffd978',
      emissive: new THREE.Color('#f4b942'),
      emissiveIntensity: 1.9,
      roughness: 0.26,
      metalness: 0.14,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    })
  );
  const guidanceGeom = createGuidanceChevronGeometry();
  const guidanceMesh = new THREE.Mesh(guidanceGeom, guidanceMat);
  guidanceMesh.name = 'sealing-s2-guidance-marker';
  guidanceMesh.layers.set(LAYER_THEN);
  guidanceMesh.castShadow = false;
  guidanceMesh.receiveShadow = false;
  guidanceMesh.renderOrder = 8;
  const GUIDANCE_BASE_X = -19.2;
  const GUIDANCE_BASE_Y = 0.22;
  guidanceMesh.position.set(GUIDANCE_BASE_X, GUIDANCE_BASE_Y, 0.0);
  guidanceMesh.visible = false;
  root.add(guidanceMesh);

  let guidanceActive = false;
  let guidanceElapsed = 0;
  let guidanceDuration = 8.0;
  let warmupVisible = false;

  function triggerGuidanceBeat(durationSeconds = 8.0) {
    guidanceActive = true;
    guidanceElapsed = 0;
    guidanceDuration = Math.max(1.0, Number(durationSeconds) || 8.0);
    guidanceMesh.position.set(GUIDANCE_BASE_X, GUIDANCE_BASE_Y, 0.0);
    guidanceMat.opacity = 0.84;
    guidanceMesh.visible = true;
    return true;
  }

  function clearGuidance() {
    guidanceActive = false;
    guidanceElapsed = 0;
    if (!warmupVisible) {
      guidanceMesh.visible = false;
    }
    return true;
  }

  function setWarmupVisible(visible) {
    warmupVisible = Boolean(visible);
    if (warmupVisible) {
      guidanceMesh.position.set(GUIDANCE_BASE_X, GUIDANCE_BASE_Y, 0.0);
      guidanceMat.opacity = 0.5;
      guidanceMesh.visible = true;
    } else {
      guidanceMesh.visible = guidanceActive;
      guidanceMat.opacity = guidanceActive ? 0.84 : 0.0;
    }
  }

  function tick(dt) {
    if (!guidanceActive || warmupVisible) return;
    if (dt > 0) {
      guidanceElapsed += dt;
    }
    if (guidanceElapsed >= guidanceDuration) {
      clearGuidance();
      return;
    }

    // Gentle forward drift (+X toward Merrow market street) + warm gold pulse, fading cleanly in the final 1.2 s.
    const remaining = guidanceDuration - guidanceElapsed;
    const fadeIn = Math.min(1.0, guidanceElapsed / 0.25);
    const fadeOut = remaining < 1.2 ? Math.max(0.0, remaining / 1.2) : 1.0;
    const pulse = 0.72 + 0.28 * Math.sin(guidanceElapsed * 4.4);
    guidanceMat.opacity = 0.84 * fadeIn * fadeOut * pulse;

    const drift = ((guidanceElapsed * 0.65) % 1.0) * 0.42;
    guidanceMesh.position.x = GUIDANCE_BASE_X + drift;
    guidanceMesh.position.y = GUIDANCE_BASE_Y + Math.sin(guidanceElapsed * 2.8) * 0.04;
  }

  function dispose() {
    root.remove(guidanceMesh);
    guidanceGeom.dispose();
  }

  return {
    id: 'sealing-s2',
    bounds: S2_BOUNDS,
    spawns: S2_SPAWNS,
    triggers: S2_TRIGGERS,
    guidanceMesh,
    guidanceMat,
    get guidanceActive() {
      return guidanceActive;
    },
    get foliageCount() {
      return arcadeFoliage.length;
    },
    triggerGuidanceBeat,
    clearGuidance,
    setWarmupVisible,
    tick,
    dispose,
  };
}
