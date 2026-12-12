import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from '../core/math.js';
import { LAYER_NOW, LAYER_SHARED, LAYER_THEN } from '../world/levelMerrow.js';

const RESET_DELAY_SECONDS = 3.0;
const FLIP_DOWN_ANGLE = -Math.PI * 0.48;
const HIT_FLASH_DURATION = 0.16;

// Reusable scratch objects for zero-allocation ray tests.
const _invMat = new THREE.Matrix4();
const _localOrigin = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _localHit = new THREE.Vector3();
const _localNormal = new THREE.Vector3();
const _worldHit = new THREE.Vector3();
const _worldNormal = new THREE.Vector3();
const _normalMat = new THREE.Matrix3();

/**
 * Generates a crisp high-contrast painted steel target plate texture.
 * THEN uses warm harbour-range ivory/ochre rings; NOW uses cold Authority slate/teal rings.
 */
function createPlateTexture(timeline) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');

  const isNow = timeline === 1;
  const frameGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  frameGrad.addColorStop(0.0, isNow ? '#36424e' : '#585247');
  frameGrad.addColorStop(1.0, isNow ? '#212931' : '#3a362e');
  ctx.fillStyle = frameGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle metallic frame border.
  ctx.strokeStyle = isNow ? '#46d8d2' : '#f4b942';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  // Inner brushed painted-steel silhouette face.
  const faceGrad = ctx.createLinearGradient(0, 28, 0, canvas.height - 28);
  faceGrad.addColorStop(0.0, isNow ? '#d2dee6' : '#f0e7d2');
  faceGrad.addColorStop(1.0, isNow ? '#a6b6c2' : '#d2c5ab');
  ctx.fillStyle = faceGrad;
  ctx.fillRect(28, 28, canvas.width - 56, canvas.height - 56);

  // Horizontal brushed-steel micro grain & subtle range wear scuffs.
  ctx.fillStyle = 'rgba(20, 26, 32, 0.045)';
  for (let y = 30; y < canvas.height - 30; y += 3) {
    ctx.fillRect(28, y, canvas.width - 56, 1);
  }
  const scuffs = [
    [94, 152, 7],
    [168, 206, 6],
    [118, 232, 5],
    [152, 134, 5],
  ];
  for (const [sx, sy, sr] of scuffs) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34, 38, 44, 0.22)';
    ctx.fill();
  }

  // Four corner mounting bolts.
  for (const [bx, by] of [
    [40, 40],
    [canvas.width - 40, 40],
    [40, canvas.height - 40],
    [canvas.width - 40, canvas.height - 40],
  ]) {
    ctx.beginPath();
    ctx.arc(bx, by, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#384048';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Concentric range rings centered on the chest zone.
  const cx = canvas.width * 0.5;
  const cy = canvas.height * 0.48;
  const rings = [
    { r: 86, stroke: '#1f252b', width: 6 },
    { r: 58, stroke: isNow ? '#2c7e80' : '#a8442a', width: 6 },
    { r: 30, stroke: '#1f252b', width: 5 },
  ];
  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.strokeStyle = ring.stroke;
    ctx.lineWidth = ring.width;
    ctx.stroke();
  }

  // Center bullseye dot.
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, Math.PI * 2);
  ctx.fillStyle = isNow ? '#2aa39e' : '#b83c26';
  ctx.fill();

  // Horizontal scoring ticks.
  ctx.fillStyle = 'rgba(24, 28, 32, 0.65)';
  ctx.fillRect(42, cy - 2, 24, 4);
  ctx.fillRect(canvas.width - 66, cy - 2, 24, 4);

  // Bottom range stencil label.
  ctx.fillStyle = '#181d22';
  ctx.font = '700 22px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isNow ? 'ARC-2650' : 'MRW-2411', cx, canvas.height - 46);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Exact ray vs axis-aligned box test in local target space.
 * Returns `{ t, nx, ny, nz }` or `null`.
 */
function intersectLocalBox(ox, oy, oz, dx, dy, dz, hx, hy, hz, cy, maxDist) {
  const minX = -hx;
  const maxX = hx;
  const minY = cy - hy;
  const maxY = cy + hy;
  const minZ = -hz;
  const maxZ = hz;

  let tMin = 0;
  let tMax = maxDist;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  // X slab
  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      nx = sign;
      ny = 0;
      nz = 0;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  // Y slab
  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      nx = 0;
      ny = sign;
      nz = 0;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  // Z slab
  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      nx = 0;
      ny = 0;
      nz = sign;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (tMin < 0 || tMin >= maxDist) return null;
  return { t: tMin, nx, ny, nz };
}

/**
 * Default Merrow shooting-lane target placements:
 * - 3 THEN-only steel targets (Layer 1)
 * - 3 NOW-only steel targets (Layer 2)
 * Positioned in clear lanes away from existing collision paths and shift-denial zones.
 */
const MERROW_TARGET_SPECS = Object.freeze([
  // THEN (2411) targets
  { id: 'then-range-1', timeline: 0, x: 2.4, y: 0.0, z: -0.6, rotY: -Math.PI / 2 },
  { id: 'then-range-2', timeline: 0, x: 6.4, y: 0.0, z: -1.6, rotY: -Math.PI / 2 },
  { id: 'then-range-3', timeline: 0, x: 10.8, y: 0.0, z: 0.9, rotY: -Math.PI / 2 },

  // NOW (2650) targets
  { id: 'now-range-1', timeline: 1, x: 2.4, y: 0.0, z: 0.9, rotY: -Math.PI / 2 },
  { id: 'now-range-2', timeline: 1, x: 9.2, y: 0.0, z: -0.2, rotY: -Math.PI / 2 },
  { id: 'now-range-3', timeline: 1, x: 14.2, y: 0.0, z: 1.4, rotY: -Math.PI / 2 },
]);

/**
 * Creates the reactive range-target and hittable-entity registry for Merrow.
 * Targets flip down when hit, ring audibly via weapon/audio, and pop back up after 3 s.
 * Keeps the hittable entity API (`hit(point, normal, damage, isHead)`) ready for full enemies.
 */
export function createTargets({ scene, specs = MERROW_TARGET_SPECS } = {}) {
  const root = new THREE.Group();
  root.name = 'merrow-targets';
  scene.add(root);

  // Shared merged geometries so each target costs only 2 meshes (1 static stand + 1 pivoting plate).
  const baseGeom = new THREE.BoxGeometry(0.52, 0.06, 0.52).translate(0, 0.03, 0);
  const postGeom = new THREE.BoxGeometry(0.08, 1.0, 0.08).translate(0, 0.53, 0);
  const bracketGeom = new THREE.CylinderGeometry(0.045, 0.045, 0.24, 10)
    .rotateZ(Math.PI * 0.5)
    .translate(0, 1.02, 0);
  const standGeom = mergeGeometries(
    [baseGeom.toNonIndexed(), postGeom.toNonIndexed(), bracketGeom.toNonIndexed()],
    false
  );
  baseGeom.dispose();
  postGeom.dispose();
  bracketGeom.dispose();

  // Steel torso plate (0.56 m wide x 0.74 m tall x 0.045 m thick) + upper head gong.
  const torsoGeom = new THREE.BoxGeometry(0.56, 0.74, 0.045).translate(0, 0.42, 0);
  const headGeom = new THREE.CylinderGeometry(0.145, 0.145, 0.045, 16)
    .rotateX(Math.PI * 0.5)
    .translate(0, 0.92, 0);
  const plateGeom = mergeGeometries([torsoGeom.toNonIndexed(), headGeom.toNonIndexed()], false);
  torsoGeom.dispose();
  headGeom.dispose();

  const postMat = new THREE.MeshStandardMaterial({
    color: '#323b44',
    roughness: 0.42,
    metalness: 0.86,
    envMapIntensity: 1.3,
  });

  const thenPlateTex = createPlateTexture(0);
  const nowPlateTex = createPlateTexture(1);

  const thenBasePlateMat = new THREE.MeshStandardMaterial({
    map: thenPlateTex,
    roughness: 0.36,
    metalness: 0.68,
    envMapIntensity: 1.25,
    emissive: new THREE.Color('#f4b942'),
    emissiveIntensity: 0.0,
  });

  const nowBasePlateMat = new THREE.MeshStandardMaterial({
    map: nowPlateTex,
    roughness: 0.34,
    metalness: 0.72,
    envMapIntensity: 1.3,
    emissive: new THREE.Color('#46d8d2'),
    emissiveIntensity: 0.0,
  });

  const entities = [];
  const ownedMaterials = [postMat, thenBasePlateMat, nowBasePlateMat];
  const ownedTextures = [thenPlateTex, nowPlateTex];
  const ownedGeometries = [standGeom, plateGeom];

  function applyLayer(obj, layer) {
    obj.traverse((child) => {
      child.layers.set(layer);
    });
  }

  /**
   * Builds a single reactive steel range target implementing the shared hittable API:
   *   `hit(point, normal, damage, isHead)`
   */
  function buildSteelTarget(spec, options = {}) {
    const groupId = options.groupId ?? spec.groupId ?? 'merrow';
    const stayDown = Boolean(options.stayDown ?? spec.stayDown);
    let active = options.active !== undefined ? Boolean(options.active) : spec.active !== false;
    const layer =
      spec.timeline === 1 ? LAYER_NOW : spec.timeline === 0 ? LAYER_THEN : LAYER_SHARED;

    const group = new THREE.Group();
    group.name = `target-${spec.id}`;
    group.position.set(spec.x, spec.y, spec.z);
    group.rotation.y = spec.rotY ?? 0;

    // Static base, post, and top pivot axle (single merged mesh).
    const standMesh = new THREE.Mesh(standGeom, postMat);
    standMesh.castShadow = true;
    standMesh.receiveShadow = true;
    group.add(standMesh);

    // Individual plate material clone (shares shader program & texture) so hit flash is per-target.
    const plateMat = (spec.timeline === 1 ? nowBasePlateMat : thenBasePlateMat).clone();
    ownedMaterials.push(plateMat);

    // Pivoting plate assembly rooted at the top axle (y = 1.02 m).
    const pivot = new THREE.Group();
    pivot.name = `${spec.id}-pivot`;
    pivot.position.y = 1.02;
    group.add(pivot);

    const plateMesh = new THREE.Mesh(plateGeom, plateMat);
    plateMesh.castShadow = true;
    plateMesh.receiveShadow = true;
    pivot.add(plateMesh);

    applyLayer(group, layer);
    group.visible = active;
    root.add(group);
    group.updateMatrixWorld(true);

    // Hitbox half-extents in `pivot` local space (slightly generous thickness for reliable ray hits).
    const torsoHalf = { hx: 0.30, hy: 0.39, hz: 0.06, cy: 0.42 };
    const headHalf = { hx: 0.16, hy: 0.16, hz: 0.06, cy: 0.92 };

    let down = false;
    let angle = 0;
    let angularVel = 0;
    let resetTimer = 0;
    let hitFlashTimer = 0;
    let hitCount = 0;
    let lastDamage = 0;
    let lastHitWasHead = false;

    const aimPoint = new THREE.Vector3();

    const entity = {
      id: spec.id,
      groupId,
      kind: 'steel-plate',
      timeline: spec.timeline,
      layer,
      group,
      pivot,

      get active() {
        return active;
      },
      get isDown() {
        return down;
      },
      get hitCount() {
        return hitCount;
      },
      get resetTimer() {
        return resetTimer;
      },

      setActive(nextActive) {
        active = Boolean(nextActive);
        group.visible = active;
        return active;
      },

      isHittable() {
        return active && !down;
      },

      getWorldAimPoint(out = aimPoint) {
        group.updateMatrixWorld(true);
        out.set(0, 0.42, 0);
        pivot.localToWorld(out);
        return out;
      },

      raycast(origin, dir, maxDist) {
        if (down) return null;
        pivot.updateMatrixWorld(true);
        _invMat.copy(pivot.matrixWorld).invert();

        _localOrigin.copy(origin).applyMatrix4(_invMat);
        _localDir.copy(dir).transformDirection(_invMat).normalize();

        const torsoHit = intersectLocalBox(
          _localOrigin.x,
          _localOrigin.y,
          _localOrigin.z,
          _localDir.x,
          _localDir.y,
          _localDir.z,
          torsoHalf.hx,
          torsoHalf.hy,
          torsoHalf.hz,
          torsoHalf.cy,
          maxDist
        );
        const headHit = intersectLocalBox(
          _localOrigin.x,
          _localOrigin.y,
          _localOrigin.z,
          _localDir.x,
          _localDir.y,
          _localDir.z,
          headHalf.hx,
          headHalf.hy,
          headHalf.hz,
          headHalf.cy,
          maxDist
        );

        let best = null;
        let isHead = false;
        if (torsoHit && headHit) {
          if (headHit.t < torsoHit.t) {
            best = headHit;
            isHead = true;
          } else {
            best = torsoHit;
            isHead = false;
          }
        } else if (headHit) {
          best = headHit;
          isHead = true;
        } else if (torsoHit) {
          best = torsoHit;
          isHead = false;
        }

        if (!best) return null;

        _localHit.copy(_localOrigin).addScaledVector(_localDir, best.t);
        _worldHit.copy(_localHit).applyMatrix4(pivot.matrixWorld);
        const worldDist = _worldHit.distanceTo(origin);
        if (worldDist >= maxDist) return null;

        _localNormal.set(best.nx, best.ny, best.nz);
        _normalMat.getNormalMatrix(pivot.matrixWorld);
        _worldNormal.copy(_localNormal).applyMatrix3(_normalMat).normalize();

        return {
          hit: true,
          distance: worldDist,
          point: _worldHit.clone(),
          normal: _worldNormal.clone(),
          target: entity,
          isHead,
          material: 'steel',
        };
      },

      /**
       * Unified combat hit API (shared by range targets now and salvage-crew enemies later).
       */
      hit(_point, _normal, damage = 25, isHead = false) {
        if (down) {
          return {
            hit: false,
            targetId: entity.id,
            isHead,
            damage: 0,
            material: 'steel',
            flipped: false,
          };
        }

        hitCount += 1;
        lastDamage = damage;
        lastHitWasHead = Boolean(isHead);
        down = true;
        resetTimer = RESET_DELAY_SECONDS;
        hitFlashTimer = HIT_FLASH_DURATION;
        angularVel = -14.5;
        plateMat.emissiveIntensity = 1.65;

        return {
          hit: true,
          targetId: entity.id,
          isHead: Boolean(isHead),
          damage,
          material: 'steel',
          flipped: true,
        };
      },

      reset() {
        down = false;
        angle = 0;
        angularVel = 0;
        resetTimer = 0;
        hitFlashTimer = 0;
        pivot.rotation.x = 0;
        plateMat.emissiveIntensity = 0;
        group.updateMatrixWorld(true);
      },

      tick(dt) {
        if (dt <= 0) return;

        if (hitFlashTimer > 0) {
          hitFlashTimer = Math.max(0, hitFlashTimer - dt);
          plateMat.emissiveIntensity = (hitFlashTimer / HIT_FLASH_DURATION) * 1.65;
        } else if (plateMat.emissiveIntensity !== 0) {
          plateMat.emissiveIntensity = 0;
        }

        if (down && !stayDown) {
          resetTimer = Math.max(0, resetTimer - dt);
          if (resetTimer <= 0) {
            down = false;
            angularVel = 9.5;
          }
        }

        const targetAngle = down ? FLIP_DOWN_ANGLE : 0;
        // Snappy spring-damped flip motion.
        const stiffness = down ? 95 : 120;
        const damping = down ? 13 : 15;
        const force = (targetAngle - angle) * stiffness - angularVel * damping;
        angularVel += force * dt;
        angle = clamp(angle + angularVel * dt, FLIP_DOWN_ANGLE - 0.12, 0.14);

        if (Math.abs(targetAngle - angle) < 0.001 && Math.abs(angularVel) < 0.01) {
          angle = targetAngle;
          angularVel = 0;
        }

        if (Math.abs(pivot.rotation.x - angle) > 1e-5) {
          pivot.rotation.x = angle;
          pivot.updateMatrixWorld(true);
        }
      },

      getState() {
        const pt = entity.getWorldAimPoint();
        return {
          id: entity.id,
          groupId,
          active,
          kind: entity.kind,
          timeline: entity.timeline,
          down,
          hittable: !down,
          hitCount,
          lastDamage,
          lastHitWasHead,
          resetTimer: Number(resetTimer.toFixed(3)),
          angle: Number(angle.toFixed(4)),
          pos: {
            x: Number(spec.x.toFixed(3)),
            y: Number(spec.y.toFixed(3)),
            z: Number(spec.z.toFixed(3)),
          },
          aimPoint: {
            x: Number(pt.x.toFixed(3)),
            y: Number(pt.y.toFixed(3)),
            z: Number(pt.z.toFixed(3)),
          },
        };
      },
    };

    return entity;
  }

  for (const spec of specs) {
    entities.push(buildSteelTarget(spec, { groupId: spec.groupId ?? 'merrow', active: spec.active !== false }));
  }

  function addGroup(groupId, groupSpecs, { active = true, stayDown = false } = {}) {
    const added = [];
    for (let i = 0; i < groupSpecs.length; i++) {
      const spec = groupSpecs[i];
      const existing = entities.find((e) => e.id === spec.id);
      if (existing) {
        existing.setActive?.(active);
        added.push(existing);
        continue;
      }
      const entity = buildSteelTarget(spec, {
        groupId,
        active,
        stayDown: spec.stayDown !== undefined ? spec.stayDown : stayDown,
      });
      entities.push(entity);
      added.push(entity);
    }
    return added.map((e) => e.getState());
  }

  function setGroupActive(groupId, nextActive) {
    let count = 0;
    for (let i = 0; i < entities.length; i++) {
      if (entities[i].groupId !== groupId) continue;
      entities[i].setActive?.(nextActive);
      count += 1;
    }
    return count;
  }

  function resetGroup(groupId) {
    for (let i = 0; i < entities.length; i++) {
      if (entities[i].groupId !== groupId) continue;
      entities[i].reset?.();
    }
  }

  function getGroup(groupId) {
    return entities.filter((e) => e.groupId === groupId).map((e) => e.getState());
  }

  function registerTarget(entity) {
    if (entity && !entities.includes(entity)) {
      entities.push(entity);
    }
    return entity;
  }

  function unregisterTarget(entity) {
    const idx = entities.indexOf(entity);
    if (idx !== -1) {
      entities.splice(idx, 1);
      return true;
    }
    return false;
  }

  /**
   * Raycasts against all hittable targets belonging to `timeline` (or shared).
   */
  function raycast(origin, dir, maxDist = 120, timeline = 0) {
    const activeTl = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    let closest = null;
    let closestDist = maxDist;

    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i];
      if (entity.timeline !== activeTl && entity.timeline !== 'shared') continue;
      if (!entity.isHittable()) continue;

      const hit = entity.raycast(origin, dir, closestDist);
      if (hit && hit.distance < closestDist) {
        closestDist = hit.distance;
        closest = hit;
      }
    }

    return closest;
  }

  function tick(dt) {
    for (let i = 0; i < entities.length; i++) {
      if (entities[i].active === false) continue;
      entities[i].tick(dt);
    }
  }

  function resetAll() {
    for (let i = 0; i < entities.length; i++) {
      entities[i].reset?.();
    }
  }

  function getTargets(timeline = null) {
    if (timeline === null || timeline === undefined) {
      return entities.map((e) => e.getState());
    }
    const tl = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    return entities
      .filter((e) => e.timeline === tl || e.timeline === 'shared')
      .map((e) => e.getState());
  }

  function getState() {
    let totalHits = 0;
    let downCount = 0;
    for (let i = 0; i < entities.length; i++) {
      totalHits += entities[i].hitCount || 0;
      if (entities[i].isDown) downCount += 1;
    }
    return {
      count: entities.length,
      downCount,
      totalHits,
      list: getTargets(),
    };
  }

  function dispose() {
    scene.remove(root);
    for (const g of ownedGeometries) g.dispose();
    for (const m of ownedMaterials) m.dispose();
    for (const t of ownedTextures) t.dispose();
    entities.length = 0;
  }

  return {
    setVisible(visible) {
      root.visible = visible;
    },
    root,
    entities,
    addGroup,
    setGroupActive,
    resetGroup,
    getGroup,
    registerTarget,
    unregisterTarget,
    raycast,
    tick,
    resetAll,
    getTargets,
    getState,
    dispose,
  };
}
