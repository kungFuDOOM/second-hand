import * as THREE from 'three';

/**
 * SMG reload magazine swap on top of the authored clip. The authored reload carries the old magazine
 * away in the left hand; here it is let go instead: at `drop` a copy takes the magazine's pose and
 * authored speed and falls free under gravity with a slight tumble (camera space, so it falls down the
 * screen), while the real `clip` node is hidden until the hand comes back up with the new one.
 */
export const SMG_MAG_SWAP = Object.freeze({
  drop: 0.45, // s into either reload: about 2.5 cm of authored slide, clear of the magwell
  out: 0.73, // the authored magazine is back in the hand from here (the new one)
  gravity: 3.4, // m/s^2, camera space: a slower, readable fall across the lower screen
  carry: 0.45, // share of the authored hand speed the magazine keeps once let go
  // Flick on release (camera space, m/s): out toward open screen (left), a little up and toward the
  // camera, so the old magazine separates from the gun at once and reads as dropped, not held.
  kick: Object.freeze({ x: -0.5, y: 0.22, z: 0.16 }),
  tumble: Object.freeze([5.0, -3.2]), // rad/s about the magazine's X and Z
  hideAfter: 0.85, // s of fall
  floor: 0.5, // m below the release point: out of view
  nearZ: 0.14, // m of travel toward the camera before it is hidden (stays clear of the near plane)
});

/** True while the real magazine node is hidden (the old one is gone, the new one not yet in hand). */
export function smgMagHidden(t) {
  return t >= SMG_MAG_SWAP.drop && t < SMG_MAG_SWAP.out;
}

/** Fall offset (camera space, metres) and tumble after `ft` seconds (pure). */
export function smgMagFall(ft, v, out) {
  const s = SMG_MAG_SWAP;
  const k = s.kick;
  out.x = (v.x * s.carry + k.x) * ft;
  out.y = (v.y * s.carry + k.y) * ft - 0.5 * s.gravity * ft * ft;
  out.z = (v.z * s.carry + k.z) * ft;
  out.tx = s.tumble[0] * ft;
  out.tz = s.tumble[1] * ft;
  out.show = ft >= 0 && ft < s.hideAfter && -out.y < s.floor && out.z < s.nearZ;
  return out;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qt = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();

/**
 * @param clipNode   the gun's magazine node (`clip`)
 * @param anchor     camera-space root the falling copy lives under
 * @param clips      { reload_tac, reload_empty } AnimationClips holding `clip.position`
 */
export function createSmgMagSwap({ clipNode, anchor, clips }) {
  if (!clipNode) return { update() {}, reset() {} };
  const fallen = clipNode.clone();
  fallen.name = 'vm-smg-mag-drop';
  fallen.visible = false;
  fallen.matrixAutoUpdate = false;
  anchor.add(fallen);

  const tracks = {};
  for (const [name, clip] of Object.entries(clips)) {
    const track = clip?.tracks.find((t) => t.name === `${clipNode.name}.position`);
    if (track) tracks[name] = { pos: track.createInterpolant(), result: null };
  }

  const p0 = new THREE.Vector3();
  const v0 = new THREE.Vector3();
  const q0 = new THREE.Quaternion();
  const s0 = new THREE.Vector3();
  const fall = {};
  let released = false;
  let falling = false;
  let ft = 0;

  const local = (interp, t, out) => out.fromArray(interp.evaluate(t));

  /** Takes the magazine's pose and authored velocity at `drop`, in anchor space. */
  function release(name) {
    const interp = tracks[name].pos;
    const parent = clipNode.parent;
    const h = 0.015;
    parent.updateWorldMatrix(true, false);
    _m.copy(anchor.matrixWorld).invert();
    local(interp, SMG_MAG_SWAP.drop, p0);
    parent.localToWorld(p0).applyMatrix4(_m);
    local(interp, SMG_MAG_SWAP.drop + h, _a);
    local(interp, SMG_MAG_SWAP.drop - h, _b);
    parent.localToWorld(_a).applyMatrix4(_m);
    parent.localToWorld(_b).applyMatrix4(_m);
    v0.subVectors(_a, _b).divideScalar(2 * h);
    clipNode.updateWorldMatrix(false, false);
    _m.multiply(clipNode.matrixWorld).decompose(_a, q0, s0);
  }

  /**
   * @param name  current SMG clip, `t` its time; `reloading` while a reload owns it
   * @param dt    frame time (0 when frozen by a seek)
   */
  function update(name, t, reloading, dt) {
    const swapping = reloading && tracks[name] !== undefined;
    if (!swapping || t < SMG_MAG_SWAP.drop) released = false;
    else if (!released) {
      released = true;
      release(name);
      falling = true;
      ft = t - SMG_MAG_SWAP.drop;
      dt = 0;
    }
    clipNode.visible = !(swapping && smgMagHidden(t));
    // A frozen seek reports the fall at the clip time, so scrubbing shows the right pose.
    if (dt === 0 && released && falling) ft = Math.max(0, t - SMG_MAG_SWAP.drop);

    if (!falling) return;
    ft += dt;
    smgMagFall(ft, v0, fall);
    if (!fall.show) {
      falling = false;
      fallen.visible = false;
      return;
    }
    _e.set(fall.tx, 0, fall.tz, 'XYZ');
    _q.copy(q0).multiply(_qt.setFromEuler(_e));
    _a.copy(p0).set(p0.x + fall.x, p0.y + fall.y, p0.z + fall.z);
    fallen.matrix.compose(_a, _q, s0);
    fallen.visible = true;
    fallen.updateMatrixWorld(true);
  }

  /** Puts the real magazine back (cancel, weapon switch); a copy already falling finishes its fall. */
  function reset() {
    clipNode.visible = true;
    released = false;
  }

  return { update, reset, fallen };
}
