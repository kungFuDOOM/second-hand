import * as THREE from 'three';
import { clamp } from '../core/math.js';

const VERTICAL_EPS = 0.01;
const HORIZ_EPS = 1e-4;
const MAX_SUBSTEP_DIST = 0.1;
const DEFAULT_STEP_HEIGHT = 0.35;
const DEFAULT_GROUND_SNAP = 0.35;
const CLEARANCE_DIRS = 16;

const _tmpBox3 = new THREE.Box3();
const _pushRes = { pushX: 0, pushZ: 0, nx: 0, nz: 0, pen: 0 };

/**
 * Exact upright capsule vs AABB overlap test.
 * Capsule foot is at (x, y, z) and spans vertically [y, y + height].
 */
function capsuleOverlapsBox(x, y, z, radius, height, box, margin = 0) {
  const r = Math.max(0.001, radius - margin);
  const segBot = y + Math.min(r, height * 0.5);
  const segTop = y + Math.max(height - r, height * 0.5);

  let dy = 0;
  if (segTop < box.minY) {
    dy = segTop - box.minY;
  } else if (segBot > box.maxY) {
    dy = segBot - box.maxY;
  }

  const cx = clamp(x, box.minX, box.maxX);
  const cz = clamp(z, box.minZ, box.maxZ);
  const dx = x - cx;
  const dz = z - cz;

  return dx * dx + dy * dy + dz * dz < r * r;
}

/**
 * 2D circle vs AABB footprint overlap check (used for floor/ceiling sweeps).
 */
function circleOverlapsBoxXZ(x, z, radius, box) {
  const cx = clamp(x, box.minX, box.maxX);
  const cz = clamp(z, box.minZ, box.maxZ);
  const dx = x - cx;
  const dz = z - cz;
  return dx * dx + dz * dz < radius * radius;
}

/**
 * Computes minimum horizontal push-out vector (pushX, pushZ) and outward normal
 * for a circle of radius `r` centered at (x, z) penetrating an AABB in XZ.
 * Returns null if no overlap.
 */
function pushCircleOutOfBoxXZ(x, z, r, box) {
  const cx = clamp(x, box.minX, box.maxX);
  const cz = clamp(z, box.minZ, box.maxZ);
  const dx = x - cx;
  const dz = z - cz;
  const distSq = dx * dx + dz * dz;

  if (distSq >= r * r) return null;

  if (distSq > 1e-10) {
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const nz = dz / dist;
    const pen = r - dist;
    _pushRes.pushX = nx * pen;
    _pushRes.pushZ = nz * pen;
    _pushRes.nx = nx;
    _pushRes.nz = nz;
    _pushRes.pen = pen;
    return _pushRes;
  }

  // Center is inside the box footprint: push out along the shallowest face.
  const penLeft = x - box.minX + r;
  const penRight = box.maxX - x + r;
  const penBack = z - box.minZ + r;
  const penFront = box.maxZ - z + r;

  let minPen = penLeft;
  let nx = -1;
  let nz = 0;

  if (penRight < minPen) {
    minPen = penRight;
    nx = 1;
    nz = 0;
  }
  if (penBack < minPen) {
    minPen = penBack;
    nx = 0;
    nz = -1;
  }
  if (penFront < minPen) {
    minPen = penFront;
    nx = 0;
    nz = 1;
  }

  _pushRes.pushX = nx * minPen;
  _pushRes.pushZ = nz * minPen;
  _pushRes.nx = nx;
  _pushRes.nz = nz;
  _pushRes.pen = minPen;
  return _pushRes;
}

/**
 * Swept upright capsule vs AABB collision world.
 * Designed as an instantiable class so U4 can hold two independent timelines
 * (THEN and NOW) and swap the active world by a single pointer flip.
 */
export class CollisionWorld {
  constructor(name = 'world') {
    this.name = name;
    this.boxes = [];
    this._nextId = 1;
    // Reusable scratch objects to keep per-frame moveCapsule() allocation-free.
    this._horizRes = { hit: false, blockingBox: null, normalX: 0, normalZ: 0 };
    this._sweepRes = { hitWall: false, blockingBox: null };
    this._flatPos = { x: 0, y: 0, z: 0 };
    this._flatVel = { x: 0, y: 0, z: 0 };
    this._stepPos = { x: 0, y: 0, z: 0 };
    this._stepVel = { x: 0, y: 0, z: 0 };
    this._moveRes = {
      grounded: false,
      landed: false,
      landSpeed: 0,
      hitCeiling: false,
      hitWall: false,
      steppedUp: false,
      stepDeltaY: 0,
      groundY: -Infinity,
      blockingBox: null,
    };
  }

  addBox(minX, minY, minZ, maxX, maxY, maxZ, meta = {}) {
    const box = {
      id: meta.id ?? `${this.name}-box-${this._nextId++}`,
      minX: Math.min(minX, maxX),
      minY: Math.min(minY, maxY),
      minZ: Math.min(minZ, maxZ),
      maxX: Math.max(minX, maxX),
      maxY: Math.max(minY, maxY),
      maxZ: Math.max(minZ, maxZ),
      tag: meta.tag ?? 'solid',
      seeThrough: Boolean(meta.seeThrough), // railings: stop a body, not a bullet or a sight line
      mesh: meta.mesh ?? null,
      userData: meta.userData ?? null,
    };
    this.boxes.push(box);
    return box;
  }

  addFromCenterSize(cx, cy, cz, sx, sy, sz, meta = {}) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    return this.addBox(cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz, meta);
  }

  addFromMesh(mesh, meta = {}) {
    mesh.updateWorldMatrix(true, false);
    _tmpBox3.setFromObject(mesh);
    return this.addBox(
      _tmpBox3.min.x,
      _tmpBox3.min.y,
      _tmpBox3.min.z,
      _tmpBox3.max.x,
      _tmpBox3.max.y,
      _tmpBox3.max.z,
      { ...meta, mesh }
    );
  }

  removeBox(box) {
    const idx = this.boxes.indexOf(box);
    if (idx !== -1) {
      this.boxes.splice(idx, 1);
      return true;
    }
    return false;
  }

  clear() {
    this.boxes.length = 0;
  }

  /**
   * Returns the first AABB overlapping the upright capsule, or null if clear.
   */
  testOverlap(x, y, z, radius, height, margin = 0.002) {
    for (let i = 0; i < this.boxes.length; i++) {
      const box = this.boxes[i];
      if (capsuleOverlapsBox(x, y, z, radius, height, box, margin)) {
        return box;
      }
    }
    return null;
  }

  /**
   * Checks whether a capsule at (x, y, z) has enough vertical clearance to expand
   * to `targetHeight` (used when standing up from crouch or slide).
   */
  hasHeadroom(x, y, z, radius, targetHeight) {
    return this.testOverlap(x, y + VERTICAL_EPS, z, radius, targetHeight - VERTICAL_EPS, 0.004) === null;
  }

  /**
   * Resolves horizontal overlaps for an upright capsule at (pos.x, pos.y, pos.z).
   * Projects optional `vel` to slide cleanly along contacted wall normals.
   */
  resolveHorizontal(pos, radius, height, vel = null, maxIterations = 4) {
    let hit = false;
    let blockingBox = null;
    let lastNx = 0;
    let lastNz = 0;
    const yBot = pos.y + VERTICAL_EPS;
    const yTop = pos.y + height - VERTICAL_EPS;

    for (let iter = 0; iter < maxIterations; iter++) {
      let moved = false;

      for (let i = 0; i < this.boxes.length; i++) {
        const box = this.boxes[i];
        // Ignore floors below feet and ceilings at or above head.
        if (box.maxY <= yBot || box.minY >= yTop) continue;

        const res = pushCircleOutOfBoxXZ(pos.x, pos.z, radius, box);
        if (!res) continue;

        pos.x += res.pushX;
        pos.z += res.pushZ;
        hit = true;
        moved = true;
        blockingBox = box;
        lastNx = res.nx;
        lastNz = res.nz;

        if (vel) {
          const vn = vel.x * res.nx + vel.z * res.nz;
          if (vn < 0) {
            vel.x -= res.nx * vn;
            vel.z -= res.nz * vn;
          }
        }
      }

      if (!moved) break;
    }

    const out = this._horizRes;
    out.hit = hit;
    out.blockingBox = blockingBox;
    out.normalX = lastNx;
    out.normalZ = lastNz;
    return out;
  }

  /**
   * Highest solid top surface at or below `maxY` within `maxDrop` meters.
   * Returns -Infinity if no supporting surface is found.
   */
  floorAt(x, z, maxY, radius, maxDrop = 100) {
    const r = Math.max(0.01, radius - HORIZ_EPS);
    const minY = maxY - maxDrop;
    let bestY = -Infinity;

    for (let i = 0; i < this.boxes.length; i++) {
      const box = this.boxes[i];
      if (box.maxY > maxY + VERTICAL_EPS || box.maxY < minY) continue;
      if (!circleOverlapsBoxXZ(x, z, r, box)) continue;
      if (box.maxY > bestY) {
        bestY = box.maxY;
      }
    }

    return bestY;
  }

  /**
   * Lowest solid underside ceiling at or above `minHeadY` within `maxRise` meters.
   * Returns Infinity if no ceiling is found.
   */
  ceilingAt(x, z, minHeadY, radius, maxRise = 100) {
    const r = Math.max(0.01, radius - HORIZ_EPS);
    const maxY = minHeadY + maxRise;
    let bestY = Infinity;

    for (let i = 0; i < this.boxes.length; i++) {
      const box = this.boxes[i];
      if (box.minY < minHeadY - VERTICAL_EPS || box.minY > maxY) continue;
      if (!circleOverlapsBoxXZ(x, z, r, box)) continue;
      if (box.minY < bestY) {
        bestY = box.minY;
      }
    }

    return bestY;
  }

  /**
   * Sweeps horizontal displacement (dx, dz) using substeps so fast slides
   * cannot tunnel through walls, sliding velocity smoothly along wall faces.
   */
  _sweepHorizontal(pos, vel, dx, dz, radius, height) {
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / MAX_SUBSTEP_DIST));
    const stepX = dx / steps;
    const stepZ = dz / steps;

    let hitWall = false;
    let blockingBox = null;

    for (let s = 0; s < steps; s++) {
      pos.x += stepX;
      pos.z += stepZ;
      const res = this.resolveHorizontal(pos, radius, height, vel);
      if (res.hit) {
        hitWall = true;
        blockingBox = res.blockingBox;
      }
    }

    const out = this._sweepRes;
    out.hitWall = hitWall;
    out.blockingBox = blockingBox;
    return out;
  }

  /**
   * Sweeps an upright player capsule through the AABB world with:
   * - Substepped horizontal slide collision (no tunneling or snagging)
   * - Automatic step-up up to `stepHeight` (default 0.35 m)
   * - Exact swept floor landing and ceiling clamp
   * - Ground snapping when descending steps or ramps
   */
  moveCapsule(
    pos,
    vel,
    dt,
    {
      radius = 0.38,
      height = 1.8,
      stepHeight = DEFAULT_STEP_HEIGHT,
      groundSnap = DEFAULT_GROUND_SNAP,
      wasGrounded = false,
      dyOverride = null,
    } = {}
  ) {
    const startX = pos.x;
    const startY = pos.y;
    const startZ = pos.z;

    const dx = vel.x * dt;
    const dz = vel.z * dt;
    const dy = dyOverride !== null ? dyOverride : vel.y * dt;

    // 1. Horizontal sweep (flat trial).
    const flatPos = this._flatPos;
    flatPos.x = startX;
    flatPos.y = startY;
    flatPos.z = startZ;
    const flatVel = this._flatVel;
    flatVel.x = vel.x;
    flatVel.y = vel.y;
    flatVel.z = vel.z;
    const flatSweep = this._sweepHorizontal(flatPos, flatVel, dx, dz, radius, height);

    let finalX = flatPos.x;
    let finalY = flatPos.y;
    let finalZ = flatPos.z;
    let finalVx = flatVel.x;
    let finalVz = flatVel.z;
    let hitWall = flatSweep.hitWall;
    let blockingBox = flatSweep.blockingBox;
    let steppedUp = false;
    let stepDeltaY = 0;

    // 2. Step-up trial if grounded and horizontal movement was impeded by a wall/step.
    if (wasGrounded && hitWall && (dx !== 0 || dz !== 0) && stepHeight > 0) {
      const ceilingY = this.ceilingAt(startX, startZ, startY + height, radius, stepHeight + 0.05);
      const maxLift = Math.min(stepHeight, Math.max(0, ceilingY - (startY + height) - 0.005));

      if (maxLift > 0.02) {
        const stepPos = this._stepPos;
        stepPos.x = startX;
        stepPos.y = startY + maxLift;
        stepPos.z = startZ;
        const stepVel = this._stepVel;
        stepVel.x = vel.x;
        stepVel.y = vel.y;
        stepVel.z = vel.z;
        const stepSweep = this._sweepHorizontal(stepPos, stepVel, dx, dz, radius, height);

        const flatDistSq = (flatPos.x - startX) ** 2 + (flatPos.z - startZ) ** 2;
        const stepDistSq = (stepPos.x - startX) ** 2 + (stepPos.z - startZ) ** 2;

        if (stepDistSq > flatDistSq + 1e-4) {
          // Drop stepped capsule back onto the surface below it.
          const landY = this.floorAt(
            stepPos.x,
            stepPos.z,
            stepPos.y,
            radius,
            maxLift + 0.05
          );
          if (
            landY > -Infinity &&
            landY <= startY + stepHeight + 0.005 &&
            landY > startY + 0.005 &&
            this.hasHeadroom(stepPos.x, landY, stepPos.z, radius, height)
          ) {
            finalX = stepPos.x;
            finalY = landY;
            finalZ = stepPos.z;
            finalVx = stepVel.x;
            finalVz = stepVel.z;
            hitWall = stepSweep.hitWall;
            blockingBox = stepSweep.blockingBox;
            steppedUp = true;
            stepDeltaY = landY - startY;
          }
        }
      }
    }

    pos.x = finalX;
    pos.y = finalY;
    pos.z = finalZ;
    vel.x = finalVx;
    vel.z = finalVz;

    // 3. Exact vertical sweep (floor landing & ceiling stop).
    let grounded = false;
    let landed = false;
    let landSpeed = 0;
    let hitCeiling = false;
    let groundY = -Infinity;

    if (dy > 0) {
      const ceilY = this.ceilingAt(pos.x, pos.z, pos.y + height, radius, dy + 0.02);
      if (ceilY <= pos.y + height + dy + 1e-4) {
        pos.y = Math.max(pos.y, ceilY - height);
        vel.y = 0;
        hitCeiling = true;
      } else {
        pos.y += dy;
      }
    } else {
      const drop = Math.abs(dy);
      const supportY = this.floorAt(pos.x, pos.z, pos.y + 0.015, radius, drop + 0.03);
      if (supportY > -Infinity && supportY >= pos.y + dy - 1e-4) {
        if (!wasGrounded && vel.y < 0) {
          landed = true;
          landSpeed = -vel.y;
        }
        pos.y = supportY;
        vel.y = 0;
        grounded = true;
        groundY = supportY;
      } else {
        pos.y += dy;
      }
    }

    // 4. Ground snapping when walking down steps or slopes (keeps feet glued).
    if (!grounded && wasGrounded && vel.y <= 0 && dy <= 0 && groundSnap > 0) {
      const snapY = this.floorAt(pos.x, pos.z, pos.y + 0.015, radius, groundSnap);
      if (snapY > -Infinity && this.hasHeadroom(pos.x, snapY, pos.z, radius, height)) {
        stepDeltaY += snapY - pos.y;
        pos.y = snapY;
        vel.y = 0;
        grounded = true;
        groundY = snapY;
      }
    }

    // Final safety horizontal depenetration if vertical landing shifted into a lip.
    const postRes = this.resolveHorizontal(pos, radius, height, vel, 2);
    if (postRes.hit) {
      hitWall = true;
      blockingBox = postRes.blockingBox;
    }

    const out = this._moveRes;
    out.grounded = grounded;
    out.landed = landed;
    out.landSpeed = landSpeed;
    out.hitCeiling = hitCeiling;
    out.hitWall = hitWall;
    out.steppedUp = steppedUp;
    out.stepDeltaY = stepDeltaY;
    out.groundY = groundY;
    out.blockingBox = blockingBox;
    return out;
  }

  /**
   * Verifies that an upright capsule at (x, y, z) is strictly clear of solid
   * geometry and has supporting ground beneath it so a shift cannot place the
   * player inside geometry or out in an unsupported void.
   */
  isSafeLanding(x, y, z, radius, height, { maxFloorDrop = 20.0 } = {}) {
    const bodyHeight = Math.max(0.1, height - VERTICAL_EPS);
    const blockingBox = this.testOverlap(x, y + VERTICAL_EPS, z, radius, bodyHeight, 0.001);
    if (blockingBox) {
      return { ok: false, reason: 'overlap', blockingBox, floorY: -Infinity };
    }
    const floorY = this.floorAt(x, z, y + 0.25, radius, maxFloorDrop);
    if (floorY === -Infinity) {
      return { ok: false, reason: 'no-floor', blockingBox: null, floorY: -Infinity };
    }
    return { ok: true, reason: null, blockingBox: null, floorY };
  }

  /**
   * 0.6 m clearance solver (PLAN.md section 2 & campaign 4.4) ready for U4 shift:
   * 1) Cylinder push-out at current height
   * 2) Short vertical lift (up to 0.35 m)
   * 3) 16-direction ring search up to `maxPush`
   * Returns `{ ok, x, y, z, blockingBox }`.
   */
  findClearance(x, y, z, radius, height, maxPush = 0.6) {
    const initialHit = this.testOverlap(x, y, z, radius, height, 0.002);
    if (!initialHit) {
      const landing = this.isSafeLanding(x, y, z, radius, height);
      if (landing.ok) {
        return { ok: true, x, y, z, blockingBox: null };
      }
      if (landing.reason === 'no-floor') {
        return { ok: false, x, y, z, blockingBox: null, reason: 'no-floor' };
      }
    }

    // Step 1: iterative horizontal push-out with a 2 mm skin pad to avoid face grazes.
    const candidate = { x, y, z };
    this.resolveHorizontal(candidate, radius + 0.002, height, null, 6);
    const pushDist = Math.hypot(candidate.x - x, candidate.z - z);
    if (
      pushDist <= maxPush + 1e-4 &&
      this.isSafeLanding(candidate.x, candidate.y, candidate.z, radius, height).ok
    ) {
      return { ok: true, x: candidate.x, y: candidate.y, z: candidate.z, blockingBox: null };
    }

    // Step 2: short vertical lift onto a low floor or curb.
    const liftSteps = [0.2, 0.35, Math.min(0.6, maxPush)];
    for (let i = 0; i < liftSteps.length; i++) {
      const ly = y + liftSteps[i];
      if (this.isSafeLanding(x, ly, z, radius, height).ok) {
        return { ok: true, x, y: ly, z, blockingBox: null };
      }
    }

    // Step 3: 16-direction ring search at increasing radii up to maxPush.
    const rings = [maxPush * 0.5, maxPush];
    for (let rIdx = 0; rIdx < rings.length; rIdx++) {
      const dist = rings[rIdx];
      for (let d = 0; d < CLEARANCE_DIRS; d++) {
        const angle = (d / CLEARANCE_DIRS) * Math.PI * 2;
        const tx = x + Math.cos(angle) * dist;
        const tz = z + Math.sin(angle) * dist;
        if (this.isSafeLanding(tx, y, tz, radius, height).ok) {
          return { ok: true, x: tx, y, z: tz, blockingBox: null };
        }
      }
    }

    return { ok: false, x, y, z, blockingBox: initialHit };
  }

  /**
   * The nearest place within `reach` metres where the capsule stands clear with a floor close under it, inside
   * `bounds`, or null. First the shift's own clearance, then rings that widen, on a level first and then a little up.
   */
  findSafe(x, y, z, radius, height, { reach = 3, bounds = null, drop = 1.2 } = {}) {
    const inside = (px, pz) =>
      !bounds || (px >= bounds.minX + radius && px <= bounds.maxX - radius && pz >= bounds.minZ + radius && pz <= bounds.maxZ - radius);
    const near = this.findClearance(x, y, z, radius, height, Math.min(0.6, reach));
    if (near.ok && inside(near.x, near.z)) return { x: near.x, y: near.y, z: near.z };
    for (const maxFloorDrop of [drop + 0.25, 20]) {
      for (let dist = 0; dist <= reach + 1e-6; dist += 0.3) {
        for (const lift of [0, 0.35, 0.7, 1.05]) {
          for (let d = 0; d < (dist ? CLEARANCE_DIRS : 1); d++) {
            const a = (d / CLEARANCE_DIRS) * Math.PI * 2;
            const px = x + Math.cos(a) * dist;
            const pz = z + Math.sin(a) * dist;
            if (inside(px, pz) && this.isSafeLanding(px, y + lift, pz, radius, height, { maxFloorDrop }).ok) return { x: px, y: y + lift, z: pz };
          }
        }
      }
    }
    return null;
  }

  /**
   * Slab-method raycast against all AABBs in this world.
   * `dir` should be normalized. Returns `{ hit: true, distance, point, normal, box }`
   * or `null` if nothing is hit within `maxDist`.
   */
  raycast(origin, dir, maxDist = Infinity) {
    let closestT = maxDist;
    let hitBox = null;
    let hitNx = 0;
    let hitNy = 0;
    let hitNz = 0;

    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dx = dir.x;
    const dy = dir.y;
    const dz = dir.z;

    for (let i = 0; i < this.boxes.length; i++) {
      const box = this.boxes[i];
      if (box.seeThrough) continue;

      let tMin = 0;
      let tMax = closestT;
      let nx = 0;
      let ny = 0;
      let nz = 0;

      // X slab
      if (Math.abs(dx) < 1e-8) {
        if (ox < box.minX || ox > box.maxX) continue;
      } else {
        const inv = 1 / dx;
        let t1 = (box.minX - ox) * inv;
        let t2 = (box.maxX - ox) * inv;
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
        if (tMin > tMax) continue;
      }

      // Y slab
      if (Math.abs(dy) < 1e-8) {
        if (oy < box.minY || oy > box.maxY) continue;
      } else {
        const inv = 1 / dy;
        let t1 = (box.minY - oy) * inv;
        let t2 = (box.maxY - oy) * inv;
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
        if (tMin > tMax) continue;
      }

      // Z slab
      if (Math.abs(dz) < 1e-8) {
        if (oz < box.minZ || oz > box.maxZ) continue;
      } else {
        const inv = 1 / dz;
        let t1 = (box.minZ - oz) * inv;
        let t2 = (box.maxZ - oz) * inv;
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
        if (tMin > tMax) continue;
      }

      if (tMin >= 0 && tMin < closestT) {
        closestT = tMin;
        hitBox = box;
        hitNx = nx;
        hitNy = ny;
        hitNz = nz;
      }
    }

    if (!hitBox) return null;

    return {
      hit: true,
      distance: closestT,
      point: new THREE.Vector3(
        ox + dx * closestT,
        oy + dy * closestT,
        oz + dz * closestT
      ),
      normal: new THREE.Vector3(hitNx, hitNy, hitNz),
      box: hitBox,
    };
  }
}
