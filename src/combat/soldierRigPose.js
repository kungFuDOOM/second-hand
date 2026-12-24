import * as THREE from 'three';
import { clamp } from '../core/math.js';

/**
 * Procedural upper-body aim offset, inertia/peek lean, directional hit flinch,
 * two-hand rifle left-arm 2-bone IK, and multi-stage directional death collapse
 * layered cleanly on top of the 62-bone `enemy_soldier.glb` AnimationMixer pose.
 *
 * Call `undo()` before every `mixer.update(dt)` and `apply(ctx)` after it so
 * procedural deltas never accumulate across frames. Zero per-frame allocations.
 */

const _qWorld = new THREE.Quaternion();
const _qRot = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qIdentity = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _modelQuat = new THREE.Quaternion();
const _worldRight = new THREE.Vector3();
const _worldUp = new THREE.Vector3();
const _worldFwd = new THREE.Vector3();

// Left-arm 2-bone IK scratch vectors
const _shPos = new THREE.Vector3();
const _elPos = new THREE.Vector3();
const _wrPos = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _u = new THREE.Vector3();
const _w = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _bendAxis = new THREE.Vector3();

function applyWorldAxisRotation(bone, worldAxis, angle, record) {
  if (!bone || Math.abs(angle) < 1e-4) return;
  bone.getWorldQuaternion(_qWorld);
  _qRot.setFromAxisAngle(worldAxis, angle);
  _qDelta.copy(_qWorld).invert().multiply(_qRot).multiply(_qWorld);
  bone.quaternion.multiply(_qDelta);
  record.push(bone, _qDelta);
}

function applyWorldQuatRotation(bone, worldQuat, record) {
  if (!bone) return;
  bone.getWorldQuaternion(_qWorld);
  _qDelta.copy(_qWorld).invert().multiply(worldQuat).multiply(_qWorld);
  bone.quaternion.multiply(_qDelta);
  record.push(bone, _qDelta);
}

export function createSoldierRigPose(model, rig, foregripAnchor = null) {
  const b = (name) => model.getObjectByName(name) || null;
  const bones = {
    body: b('Body'),
    hips: b('Hips'),
    abdomen: b('Abdomen'),
    torso: b('Torso'),
    chest: b('Chest'),
    neck: b('Neck'),
    head: b('Head'),
    shoulderL: b('ShoulderL'),
    upperArmL: b('UpperArmL'),
    lowerArmL: b('LowerArmL'),
    wristL: b('WristL'),
    shoulderR: b('ShoulderR'),
    upperArmR: b('UpperArmR'),
    lowerArmR: b('LowerArmR'),
    wristR: b('WristR'),
    upperLegL: b('UpperLegL'),
    lowerLegL: b('LowerLegL'),
    upperLegR: b('UpperLegR'),
    lowerLegR: b('LowerLegR'),
  };

  // Fixed-capacity undo stack (zero GC allocations)
  const MAX_DELTAS = 40;
  const deltaBones = new Array(MAX_DELTAS);
  const deltaQuats = Array.from({ length: MAX_DELTAS }, () => new THREE.Quaternion());
  let deltaCount = 0;

  let bodyPosApplied = false;
  const bodyPosOffset = new THREE.Vector3();

  const record = {
    push(bone, dq) {
      if (deltaCount >= MAX_DELTAS) return;
      deltaBones[deltaCount] = bone;
      deltaQuats[deltaCount].copy(dq);
      deltaCount += 1;
    },
  };

  function undo() {
    for (let i = deltaCount - 1; i >= 0; i--) {
      deltaQuats[i].invert();
      deltaBones[i].quaternion.multiply(deltaQuats[i]);
    }
    deltaCount = 0;
    if (bodyPosApplied && bones.body) {
      bones.body.position.sub(bodyPosOffset);
      bodyPosOffset.set(0, 0, 0);
      bodyPosApplied = false;
    }
  }

  function addBodyOffset(dx, dyDrop, dz) {
    if (!bones.body) return;
    // Map downward drop using calibrated `rig.bodyDropPerMetre`, plus lateral/forward nudge
    const scale = rig.bodyDropPerMetre.length();
    bodyPosOffset
      .copy(rig.bodyDropPerMetre)
      .multiplyScalar(dyDrop);
    // Lateral/vertical breathing offset in Body parent space
    if (Math.abs(dx) > 1e-4 || Math.abs(dz) > 1e-4) {
      // Body parent shares template orientation (just scaled by 1/assetScale)
      bodyPosOffset.x += dx * scale;
      bodyPosOffset.z += dz * scale;
    }
    bones.body.position.add(bodyPosOffset);
    bodyPosApplied = true;
  }

  /**
   * Two-bone analytical IK on the left arm (`UpperArmL -> LowerArmL -> WristL`) targeting the
   * modern carbine's `foregripAnchor` so both gloved hands stay locked to the rifle.
   */
  function solveLeftArmForegripIK(blend) {
    if (
      !foregripAnchor ||
      blend <= 0.02 ||
      !bones.upperArmL ||
      !bones.lowerArmL ||
      !bones.wristL
    ) {
      return;
    }
    model.updateMatrixWorld(true);
    foregripAnchor.getWorldPosition(_targetPos);
    bones.upperArmL.getWorldPosition(_shPos);
    bones.lowerArmL.getWorldPosition(_elPos);
    bones.wristL.getWorldPosition(_wrPos);

    const l1 = _shPos.distanceTo(_elPos);
    const l2 = _elPos.distanceTo(_wrPos);
    if (l1 < 0.05 || l2 < 0.05) return;

    // Slightly bring left shoulder forward to give comfortable two-handed reach
    if (bones.shoulderL) {
      applyWorldAxisRotation(bones.shoulderL, _worldUp, -0.26 * blend, record);
      bones.shoulderL.updateMatrixWorld(true);
      bones.upperArmL.getWorldPosition(_shPos);
      bones.lowerArmL.getWorldPosition(_elPos);
      bones.wristL.getWorldPosition(_wrPos);
    }

    _toTarget.subVectors(_targetPos, _shPos);
    const rawDist = _toTarget.length();
    const maxReach = (l1 + l2) * 0.985;
    const minReach = Math.abs(l1 - l2) + 0.02;
    const reach = clamp(rawDist, minReach, maxReach);
    if (rawDist > maxReach && rawDist > 1e-4) {
      _targetPos.copy(_shPos).addScaledVector(_toTarget, maxReach / rawDist);
    }

    // 1. Swing upper arm so shoulder->wrist points toward shoulder->target
    _u.subVectors(_wrPos, _shPos).normalize();
    _w.subVectors(_targetPos, _shPos).normalize();
    _qRot.setFromUnitVectors(_u, _w);
    if (blend < 0.999) _qRot.slerp(_qIdentity, 1 - blend);
    applyWorldQuatRotation(bones.upperArmL, _qRot, record);
    bones.upperArmL.updateMatrixWorld(true);

    // 2. Solve elbow bend angle via law of cosines around pole-plane axis (elbow drops down & left)
    bones.upperArmL.getWorldPosition(_shPos);
    bones.lowerArmL.getWorldPosition(_elPos);
    bones.wristL.getWorldPosition(_wrPos);

    const cosElbow = clamp((l1 * l1 + l2 * l2 - reach * reach) / (2 * l1 * l2), -1, 1);
    const wantedBend = Math.PI - Math.acos(cosElbow);

    _u.subVectors(_elPos, _shPos).normalize();
    _w.subVectors(_wrPos, _elPos).normalize();
    const currentBend = Math.acos(clamp(_u.dot(_w), -1, 1));

    // Pole hint: down (-Y) and soldier-left (+X in model space, which is -worldRight)
    _pole.copy(_worldUp).multiplyScalar(-0.78).addScaledVector(_worldRight, -0.62).normalize();
    _bendAxis.crossVectors(_toTarget.normalize(), _pole);
    if (_bendAxis.lengthSq() < 1e-4) _bendAxis.copy(_worldRight);
    else _bendAxis.normalize();

    const bendDelta = (wantedBend - currentBend) * blend;
    if (Math.abs(bendDelta) > 1e-3) {
      applyWorldAxisRotation(bones.lowerArmL, _bendAxis, bendDelta, record);
      bones.lowerArmL.updateMatrixWorld(true);
    }

    // 3. Re-aim upper arm so the bent wrist lands squarely on the foregrip anchor
    bones.upperArmL.getWorldPosition(_shPos);
    bones.wristL.getWorldPosition(_wrPos);
    _u.subVectors(_wrPos, _shPos).normalize();
    _w.subVectors(_targetPos, _shPos).normalize();
    _qRot.setFromUnitVectors(_u, _w);
    if (blend < 0.999) _qRot.slerp(_qIdentity, 1 - blend);
    applyWorldQuatRotation(bones.upperArmL, _qRot, record);
    bones.upperArmL.updateMatrixWorld(true);
  }

  /**
   * Applies living human procedural layers OR directional death collapse on top of mixer pose.
   */
  function apply({ motion, peekLeanRad = 0, peekOffsetSide = 0, aiming = false, hasModernRifle = false, legsSolved = false }) {
    if (!motion) return;

    model.updateMatrixWorld(true);
    model.getWorldQuaternion(_modelQuat);
    // Model space: +X is soldier left, +Y is up, +Z is forward.
    // Right-hand pitch axis (+X = soldier left, so positive rotation pitches forward/down).
    _worldRight.set(1, 0, 0).applyQuaternion(_modelQuat).normalize();
    _worldUp.set(0, 1, 0).applyQuaternion(_modelQuat).normalize();
    _worldFwd.set(0, 0, 1).applyQuaternion(_modelQuat).normalize();

    // --- DEATH COLLAPSE MODE ---
    if (motion.death.active) {
      const d = motion.death;
      addBodyOffset(0, d.pelvisDrop, 0);

      // Multi-segment spine & pelvis crumple (non-rigid, realistic weight!)
      if (bones.body) {
        applyWorldAxisRotation(bones.body, _worldRight, d.torsoPitch * 0.58, record);
        applyWorldAxisRotation(bones.body, _worldFwd, d.torsoRoll * 0.58, record);
        applyWorldAxisRotation(bones.body, _worldUp, d.torsoYaw * 0.45, record);
      }
      if (bones.torso) {
        applyWorldAxisRotation(bones.torso, _worldUp, motion.counterYaw || 0, record);
        applyWorldAxisRotation(bones.torso, _worldRight, d.torsoPitch * 0.28, record);
        applyWorldAxisRotation(bones.torso, _worldFwd, d.torsoRoll * 0.28, record);
        applyWorldAxisRotation(bones.torso, _worldUp, d.torsoYaw * 0.35, record);
      }
      if (bones.chest) {
        applyWorldAxisRotation(bones.chest, _worldRight, d.torsoPitch * 0.14, record);
        applyWorldAxisRotation(bones.chest, _worldFwd, d.torsoRoll * 0.14, record);
      }
      if (bones.head) {
        applyWorldAxisRotation(bones.head, _worldRight, d.headPitch, record);
        applyWorldAxisRotation(bones.head, _worldFwd, d.headRoll, record);
      }
      // Asymmetric knee & hip buckle
      if (bones.upperLegL) applyWorldAxisRotation(bones.upperLegL, _worldRight, d.hipPitchL, record);
      if (bones.upperLegR) applyWorldAxisRotation(bones.upperLegR, _worldRight, d.hipPitchR, record);
      if (bones.lowerLegL) applyWorldAxisRotation(bones.lowerLegL, _worldRight, d.kneeBendL, record);
      if (bones.lowerLegR) applyWorldAxisRotation(bones.lowerLegR, _worldRight, d.kneeBendR, record);
      // Limp arms splay out onto ground
      if (bones.upperArmL) {
        applyWorldAxisRotation(bones.upperArmL, _worldRight, -d.armRaiseL, record);
        applyWorldAxisRotation(bones.upperArmL, _worldFwd, -d.armOutL, record);
      }
      if (bones.upperArmR) {
        applyWorldAxisRotation(bones.upperArmR, _worldRight, -d.armRaiseR, record);
        applyWorldAxisRotation(bones.upperArmR, _worldFwd, -d.armOutR, record);
      }
      model.updateMatrixWorld(true);
      return;
    }

    // --- LIVING HUMAN MOTION MODE ---
    // 1. Subtle breathing, weight shift & cover peek lateral step
    const sideShift = motion.weightShiftX + peekOffsetSide;
    // With IK legs the pelvis is moved before the solve, or it would drag the knees off the feet.
    if (!legsSolved && (Math.abs(sideShift) > 1e-4 || Math.abs(motion.breathY) > 1e-4)) {
      addBodyOffset(sideShift, -motion.breathY, 0);
    }

    // 2. Distributed upper-body yaw aim offset + inertia/peek lean + hit flinch
    const totalYaw = motion.torsoYawOffset + motion.flinchTwist + (motion.counterYaw || 0);
    const totalPitch = motion.leanPitch + motion.flinchPitch - motion.shotKick * 0.12 - motion.aimPitch * 0.65;
    const totalRoll = motion.leanRoll + peekLeanRad + motion.flinchRoll;

    // Bracing to fire folds the waist forward and lifts the chest back, so the weapon stays level.
    const brace = motion.brace || 0;
    if (bones.abdomen) {
      applyWorldAxisRotation(bones.abdomen, _worldUp, totalYaw * 0.24, record);
      applyWorldAxisRotation(bones.abdomen, _worldRight, totalPitch * 0.22 + brace * 0.2, record);
      applyWorldAxisRotation(bones.abdomen, _worldFwd, totalRoll * 0.4, record);
    }
    if (bones.torso) {
      applyWorldAxisRotation(bones.torso, _worldUp, totalYaw * 0.34, record);
      applyWorldAxisRotation(bones.torso, _worldRight, totalPitch * 0.34, record);
      applyWorldAxisRotation(bones.torso, _worldFwd, totalRoll * 0.38, record);
    }
    if (bones.chest) {
      applyWorldAxisRotation(bones.chest, _worldUp, totalYaw * 0.42, record);
      applyWorldAxisRotation(bones.chest, _worldRight, totalPitch * 0.44 - brace * 0.19, record);
      applyWorldAxisRotation(bones.chest, _worldFwd, totalRoll * 0.22, record);
    }

    // 3. Head lead tracking + directional hit head-snap (counter-rolls slightly on peek so eyes stay level)
    const headPitch = -motion.aimPitch * 0.35 - motion.headSnap * 0.48;
    const headRoll = -peekLeanRad * 0.45 + motion.headSnap * (motion.flinchRoll >= 0 ? 0.26 : -0.26) - brace * 0.16; // cheek to the stock
    if (bones.neck) {
      applyWorldAxisRotation(bones.neck, _worldUp, motion.headYawOffset * 0.45, record);
      applyWorldAxisRotation(bones.neck, _worldRight, headPitch * 0.4, record);
    }
    if (bones.head) {
      applyWorldAxisRotation(bones.head, _worldUp, motion.headYawOffset * 0.55, record);
      applyWorldAxisRotation(bones.head, _worldRight, headPitch * 0.6, record);
      applyWorldAxisRotation(bones.head, _worldFwd, headRoll, record);
    }

    // 4. Firing weapon recoil kick on right shoulder/upper arm + optional left-arm foregrip IK
    if (bones.upperArmR && Math.abs(motion.shotKick) > 1e-3) {
      applyWorldAxisRotation(bones.upperArmR, _worldRight, -motion.shotKick * 0.24, record);
    }

    if (hasModernRifle && bones.upperArmR) {
      const tuck = aiming ? 0.22 : 0.14;
      applyWorldAxisRotation(bones.upperArmR, _worldUp, tuck, record);
    }

    if (hasModernRifle && foregripAnchor) {
      const ikWeight = aiming ? 0.96 : 0.72;
      solveLeftArmForegripIK(ikWeight);
    }
  }

  return {
    apply,
    undo,
  };
}
