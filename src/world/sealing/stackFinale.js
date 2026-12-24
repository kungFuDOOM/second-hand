import * as THREE from 'three';
import { createFireSystem } from '../../fx/fireSmoke.js';

// The Lamp Stack finale pieces (NOW 2650 only):
// - the deck panel of the east wall that the ASF cutter blows in, and what is left after;
// - the cutter itself, lying against the foot of the stack in the storm;
// - the ASF breaching charge on its cart, which Holt shoves back out of the hole onto the cutter.
// Everything sits in the stack's NOW zone group, so it is only drawn where the stack can be seen.

export const FINALE = Object.freeze({
  // The blown panel of the east wall, at lamp deck height.
  breach: Object.freeze({ x: 114.3, z0: -20.0, z1: -16.0, y0: 10.5, y1: 14.5 }),
  // The charge cart: start point on the deck, half sizes, and where it tips out of the hole.
  charge: Object.freeze({ x: 110.0, z: -18.0, halfX: 0.6, halfZ: 0.5, height: 1.05, launchX: 114.3 }),
  // Where the charge comes to rest on the cutter's deck, beside the bridge house.
  landing: Object.freeze({ x: 116.5, y: 2.2, z: -18.0 }),
  cutterDeckY: 2.2,
  pushSpeed: 1.45,
});

const DY = 10.5;
const PLAYER_RADIUS = 0.38;
const FALL_GRAVITY = 9.8;
const LANDED_HOLD = 0.95; // three last beeps on the cutter's deck, then it goes
const SINK_SECONDS = 11;

/**
 * @param {object} o
 * @param {() => object} o.createBatcher  level batcher factory (merges per material)
 * @param {object} o.materials            shared level materials
 * @param {object} o.collisionNow         NOW collision world
 * @param {THREE.Object3D} o.parent       the stack's NOW zone group
 * @param {number} o.layer                NOW camera layer
 */
export function buildStackFinale({ createBatcher, materials, collisionNow, parent, layer: N }) {
  const noShadow = { castShadow: false, receiveShadow: false };
  const B = FINALE.breach;
  const groups = [];
  const meshes = [];
  const makeGroup = (name) => {
    const g = new THREE.Group();
    g.name = name;
    parent.add(g);
    groups.push(g);
    return g;
  };
  const flushInto = (batcher, group) => {
    const list = batcher.flush(group);
    for (const m of list) m.name = m.name.replace('merrow-', 'harbour-finale-');
    meshes.push(...list);
    return list;
  };
  if (!materials.finaleSea) {
    const sea = materials.darkSteel.clone();
    sea.name = 'finaleSea';
    sea.color.set('#14222b');
    sea.roughness = 0.14;
    sea.metalness = 0.25;
    sea.envMapIntensity = 2.4;
    materials.finaleSea = sea;
  }
  const box = (b, mat, x0, y0, z0, x1, y1, z1, opts = {}) =>
    b.addBox(N, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, opts);

  // --- The intact panel, until the cutter blows it in -------------------------------------
  const plugGroup = makeGroup('sealing-s4-breach-plug');
  {
    const b = createBatcher();
    box(b, 'nowConcrete', 114.0, B.y0, B.z0, 114.6, B.y1, B.z1, { boxUvScale: 0.26 });
    box(b, 'nowConcreteDark', 113.5, B.y0, -19.35, 114.0, B.y1, -18.65, { boxUvScale: 0.3 });
    flushInto(b, plugGroup);
  }
  let plugCollider = collisionNow.addBox(114.0, B.y0, B.z0, 114.6, B.y1, B.z1, { id: 'now-s4-breach-plug', tag: 'wall' });
  // A torn lip across the bottom of the hole: shots and the charge pass, Holt does not.
  collisionNow.addBox(114.2, B.y0, B.z0, 114.6, B.y0 + 1.3, B.z1, { id: 'now-s4-breach-lip', tag: 'bound' });

  // --- What the blast leaves: torn edges, rubble, scorch, and the storm outside -------------
  const afterGroup = makeGroup('sealing-s4-breach-after');
  {
    const b = createBatcher();
    // Jagged concrete teeth round the hole and bent rebar.
    const teeth = [
      [B.z0, B.y0 + 0.3, 0.7, 0.9], [B.z0 + 0.1, B.y0 + 1.8, 0.5, 1.2], [B.z0, B.y1 - 1.0, 0.8, 1.0],
      [B.z1 - 0.6, B.y0 + 0.2, 0.6, 1.0], [B.z1 - 0.5, B.y0 + 2.2, 0.5, 0.9], [B.z1 - 0.7, B.y1 - 0.8, 0.7, 0.8],
    ];
    for (const [z, y, w, h] of teeth) box(b, 'nowConcrete', 114.0, y, z, 114.6, y + h, z + w, { rot: [0.2, 0, 0.15], boxUvScale: 0.3 });
    for (let i = 0; i < 7; i++) {
      const z = B.z0 + 0.4 + i * 0.52;
      box(b, 'darkSteel', 113.9, B.y1 - 0.3 - (i % 3) * 0.35, z, 114.9, B.y1 - 0.26 - (i % 3) * 0.35, z + 0.04, { rot: [0, 0.3 - (i % 2) * 0.6, -0.4 - (i % 3) * 0.2], ...noShadow });
    }
    box(b, 'darkSteel', 114.2, B.y0 + 0.5, B.z0, 114.3, B.y0 + 0.56, B.z1, noShadow);
    box(b, 'darkSteel', 114.2, B.y0 + 1.1, B.z0, 114.3, B.y0 + 1.16, B.z1, noShadow);
    // Rubble on the deck, either side of the cart's path (z -18 +- 0.5).
    const rubble = [
      [112.6, -21.3, 0.9, 0.5, 0.2], [113.4, -20.5, 0.6, 0.4, 0.6], [111.7, -21.0, 0.5, 0.3, 1.1],
      [112.9, -15.2, 0.8, 0.45, 0.4], [113.5, -16.0, 0.5, 0.35, 0.9], [111.9, -15.0, 0.45, 0.3, 1.4],
    ];
    for (const [x, z, s, h, r] of rubble) box(b, 'nowConcreteDark', x - s / 2, DY, z - s / 2, x + s / 2, DY + h, z + s / 2, { rot: [0.1, r, 0.08], boxUvScale: 0.4 });
    box(b, 'darkSteel', 111.0, DY + 0.005, -20.2, 114.0, DY + 0.02, -15.8, { ...noShadow, rot: [0, 0.2, 0] });
    // The storm sea, and the wall's outer face round the hole. The sea is the deck steel's own
    // shader with a dark, wet, glossy finish, so it adds no shader program.
    box(b, 'finaleSea', 114.6, -2.6, -140.0, 230.0, -2.5, 100.0, { castShadow: false, receiveShadow: true, boxUvScale: 0.05 });
    box(b, 'nowConcreteDark', 114.6, -2.5, -22.6, 115.0, 18.0, B.z0 - 0.0, { boxUvScale: 0.26 });
    box(b, 'nowConcreteDark', 114.6, -2.5, B.z1, 115.0, 18.0, -1.4, { boxUvScale: 0.26 });
    box(b, 'nowConcreteDark', 114.6, -2.5, B.z0, 115.0, B.y0, B.z1, { boxUvScale: 0.26 });
    box(b, 'nowConcreteDark', 114.6, B.y1, B.z0, 115.0, 18.0, B.z1, { boxUvScale: 0.26 });
    // The Arc's sea wall: the stack is one pier of it. It climbs far above the hole and runs off into
    // the storm both ways, banded with cold Authority lights, so the basin reads at its real size.
    const far = { castShadow: false, receiveShadow: false, boxUvScale: 0.08 };
    box(b, 'nowConcreteDark', 114.6, -2.5, -130.0, 116.2, 78.0, -22.6, far);
    box(b, 'nowConcreteDark', 114.6, -2.5, -1.4, 116.2, 78.0, 90.0, far);
    box(b, 'nowConcreteDark', 114.6, 18.0, -22.6, 116.2, 78.0, -1.4, far);
    // Buttress piers stepping out into the basin every 24 m.
    for (const pz of [-118, -94, -70, -46, 22, 46, 70]) box(b, 'nowConcrete', 116.2, -2.5, pz - 2.2, 121.0, 70.0, pz + 2.2, far);
    // Light bands: thin cold strips on the face, broken at the piers.
    for (const ly of [24.0, 38.0, 52.0, 66.0]) {
      for (const [z0, z1] of [[-128, -24], [0, 88]]) box(b, 'coldLedEmissive', 116.2, ly, z0, 116.3, ly + 0.35, z1, noShadow);
    }
    // The basin mouth: a low mole far out, so the sea has an edge under the storm.
    box(b, 'nowConcreteDark', 178.0, -2.5, -140.0, 184.0, 3.5, 100.0, far);
    box(b, 'coldLedEmissive', 177.9, 3.0, -140.0, 178.0, 3.25, 100.0, noShadow);
    flushInto(b, afterGroup);
  }

  // --- The ASF cutter, moored hard against the stack -----------------------------------------
  const cutterGroup = makeGroup('sealing-s4-cutter');
  const cutterPivot = new THREE.Vector3(119.6, -2.5, -18.0);
  const cutterRoot = new THREE.Group();
  cutterRoot.position.copy(cutterPivot);
  cutterGroup.add(cutterRoot);
  {
    const b = createBatcher();
    const P = cutterPivot;
    const cb = (mat, x0, y0, z0, x1, y1, z1, opts) => box(b, mat, x0 - P.x, y0 - P.y, z0 - P.z, x1 - P.x, y1 - P.y, z1 - P.z, opts);
    const D = FINALE.cutterDeckY;
    // Hull, bow, deck edge.
    cb('authoritySteel', 115.4, -3.4, -30.0, 123.8, D, -4.0);
    cb('authoritySteel', 116.6, -3.2, -36.0, 122.6, D, -30.0, { rot: [0, 0, 0] });
    cb('authoritySteel', 117.8, -3.0, -39.4, 121.4, D, -35.8);
    cb('darkSteel', 115.3, D, -36.0, 123.9, D + 0.3, -4.0);
    cb('safetyYellow', 115.3, D - 0.5, -30.0, 115.36, D - 0.2, -4.0, noShadow);
    // Bridge house and bridge, the mast and its arms.
    cb('authoritySteel', 117.2, D, -24.0, 122.6, D + 5.2, -12.0);
    cb('darkSteel', 117.6, D + 5.2, -23.4, 122.2, D + 8.0, -17.6);
    cb('coldLedEmissive', 117.5, D + 6.2, -23.0, 117.56, D + 7.2, -18.0, noShadow);
    cb('coldLedEmissive', 117.1, D + 2.4, -22.6, 117.16, D + 3.0, -13.4, noShadow);
    cb('darkSteel', 119.7, D + 8.0, -20.7, 120.1, D + 15.0, -20.3);
    cb('darkSteel', 118.0, D + 12.6, -20.6, 121.8, D + 12.8, -20.4, noShadow);
    cb('sodiumEmissive', 117.9, D + 12.8, -20.7, 118.2, D + 13.1, -20.3, noShadow);
    cb('sodiumEmissive', 121.6, D + 12.8, -20.7, 121.9, D + 13.1, -20.3, noShadow);
    // The gun on the fore deck, trained on the stack, and boarding lines up to the hole.
    b.addCylinder(N, 'darkSteel', 119.6 - P.x, D + 0.6 - P.y, -8.6 - P.z, 1.3, 1.5, 1.2, 12);
    cb('darkSteel', 115.8, D + 0.7, -8.85, 119.0, D + 1.0, -8.35);
    cb('darkSteel', 115.0, D + 0.3, -19.2, 115.06, 13.6, -19.14, { rot: [0, 0, 0.12], ...noShadow });
    cb('darkSteel', 115.0, D + 0.3, -16.86, 115.06, 13.2, -16.8, { rot: [0, 0, 0.14], ...noShadow });
    cb('safetyYellow', 117.16, D + 4.0, -21.6, 117.2, D + 4.8, -14.4, noShadow);
    flushInto(b, cutterRoot);
  }
  const cutterFire = createFireSystem({
    emitters: [
      { x: 116.6, y: 2.6, z: -18.0, size: 2.8, burst: 1.7 },
      { x: 119.8, y: 8.6, z: -20.4, size: 1.8, burst: 1.3 },
      { x: 120.4, y: 3.0, z: -9.0, size: 1.5, burst: 1.5 },
      { x: 117.4, y: 2.5, z: -16.0, size: 1.5 },
      { x: 119.6, y: 10.2, z: -20.0, size: 1.2 },
      { x: 121.0, y: 2.5, z: -8.4, size: 1.1 },
      { x: 118.2, y: 2.5, z: -27.0, size: 1.0 },
    ],
  });
  cutterFire.object.position.set(-cutterPivot.x, -cutterPivot.y, -cutterPivot.z);
  cutterFire.object.traverse((o) => o.layers.set(N));
  cutterRoot.add(cutterFire.object);
  cutterFire.update(-1);

  // --- The breach blast: fire and smoke at the hole, and chunks of wall thrown in ------------
  const breachFire = createFireSystem({
    emitters: [
      { x: 114.0, y: 12.4, z: -18.0, size: 1.7, burst: 1.25 },
      { x: 113.2, y: DY, z: -20.9, size: 0.5 },
      { x: 113.4, y: DY, z: -15.3, size: 0.42 },
    ],
  });
  breachFire.object.traverse((o) => o.layers.set(N));
  makeGroup('sealing-s4-breach-fire').add(breachFire.object);
  breachFire.update(-1);
  const debrisGroup = makeGroup('sealing-s4-breach-debris');
  const debrisGeom = new THREE.BoxGeometry(1, 1, 1);
  const debris = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(debrisGeom, materials.nowConcreteDark);
    m.layers.set(N);
    m.castShadow = true;
    m.receiveShadow = true;
    const s = 0.3 + (i % 3) * 0.16;
    m.scale.set(s, s * 0.7, s * 0.9);
    debrisGroup.add(m);
    debris.push({ mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), resting: false, size: s });
  }

  // --- The charge on its cart ---------------------------------------------------------------
  const chargeGroup = makeGroup('sealing-s4-charge');
  const chargeRoot = new THREE.Group();
  chargeGroup.add(chargeRoot);
  {
    const b = createBatcher();
    const C = FINALE.charge;
    box(b, 'darkSteel', -C.halfX, 0.16, -C.halfZ, C.halfX, 0.34, C.halfZ);
    for (const [wx, wz] of [[-0.42, -0.44], [0.42, -0.44], [-0.42, 0.44], [0.42, 0.44]]) {
      b.addCylinder(N, 'darkSteel', wx, 0.15, wz, 0.15, 0.15, 0.1, 10, { rot: [Math.PI * 0.5, 0, 0] });
    }
    // The device: a heavy steel canister in a cradle, yellow and black bands, a cold screen.
    b.addCylinder(N, 'authoritySteel', 0, 0.68, 0, 0.34, 0.34, 0.92, 14, { rot: [Math.PI * 0.5, 0, 0] });
    b.addCylinder(N, 'safetyYellow', 0, 0.68, -0.3, 0.355, 0.355, 0.1, 14, { rot: [Math.PI * 0.5, 0, 0], castShadow: false });
    b.addCylinder(N, 'safetyYellow', 0, 0.68, 0.3, 0.355, 0.355, 0.1, 14, { rot: [Math.PI * 0.5, 0, 0], castShadow: false });
    box(b, 'darkSteel', -0.5, 0.34, -0.42, -0.42, 0.98, 0.42);
    box(b, 'darkSteel', 0.42, 0.34, -0.42, 0.5, 0.98, 0.42);
    box(b, 'darkSteel', -0.5, 0.92, -0.06, 0.5, 0.98, 0.06);
    box(b, 'coldLedEmissive', -0.18, 1.01, -0.14, 0.18, 1.03, 0.14, noShadow);
    flushInto(b, chargeRoot);
  }
  const lampMat = materials.sodiumEmissive.clone();
  lampMat.color.set('#ff2a14');
  lampMat.emissive.set('#ff2a14');
  const lampGeom = new THREE.BoxGeometry(0.16, 0.1, 0.16);
  const lamp = new THREE.Mesh(lampGeom, lampMat);
  lamp.layers.set(N);
  lamp.position.set(0, 1.08, 0.26);
  chargeRoot.add(lamp);

  // --- State ----------------------------------------------------------------------------------
  let breached = false;
  let blastAge = -1;
  let chargeShown = false;
  let chargePhase = 'idle'; // idle | armed | falling | landed | detonated | spent
  let phaseAge = 0;
  let chargeX = FINALE.charge.x;
  let pushing = false;
  let chargeCollider = null;
  const fallVel = new THREE.Vector3();
  const chargePos = new THREE.Vector3();
  let cutterAge = -1; // seconds since the cutter blew, -1 before
  let cutterGone = false;
  let wreckAge = -1; // the outro's burning wreck, held half under
  let lampClock = 0;

  function placeChargeCollider() {
    if (chargeCollider) collisionNow.removeBox(chargeCollider);
    chargeCollider = null;
    if (!chargeShown || chargePhase !== 'armed') return;
    const C = FINALE.charge;
    chargeCollider = collisionNow.addBox(chargeX - C.halfX, DY, C.z - C.halfZ, chargeX + C.halfX, DY + C.height, C.z + C.halfZ, {
      id: 'now-s4-charge',
      tag: 'cover',
    });
  }

  function syncPieces() {
    plugGroup.visible = !breached;
    afterGroup.visible = breached;
    cutterGroup.visible = breached && (!cutterGone || wreckAge >= 0);
    debrisGroup.visible = breached;
    chargeGroup.visible = chargeShown && chargePhase !== 'detonated' && chargePhase !== 'spent';
    if (breached && plugCollider) {
      collisionNow.removeBox(plugCollider);
      plugCollider = null;
    } else if (!breached && !plugCollider) {
      plugCollider = collisionNow.addBox(114.0, B.y0, B.z0, 114.6, B.y1, B.z1, { id: 'now-s4-breach-plug', tag: 'wall' });
    }
  }

  function restDebris() {
    debris.forEach((d, i) => {
      const z = i % 2 ? -21.0 + (i % 3) * 0.3 : -15.2 - (i % 3) * 0.3;
      d.mesh.position.set(111.6 + (i % 3) * 0.8, DY + d.size * 0.3, z);
      d.mesh.rotation.set(0.3 * i, 0.7 * i, 0.2 * i);
      d.resting = true;
    });
  }

  function resetCutter() {
    cutterAge = -1;
    cutterGone = false;
    wreckAge = -1;
    cutterRoot.position.copy(cutterPivot);
    cutterRoot.rotation.set(0, 0, 0);
    cutterFire.update(-1);
  }

  /** Wall intact or blown. `blast` plays the explosion (debris, fire); otherwise it just is. */
  function setBreached(next, { blast = false } = {}) {
    breached = Boolean(next);
    if (!breached) {
      blastAge = -1;
      breachFire.update(-1);
      resetCutter();
    } else if (blast) {
      blastAge = 0;
      debris.forEach((d, i) => {
        d.mesh.position.set(114.1, B.y0 + 0.8 + (i % 3) * 1.0, B.z0 + 0.6 + i * 0.55);
        d.vel.set(-3.5 - (i % 3) * 1.8, 2.0 + (i % 2) * 2.2, (i - 2.5) * 0.7);
        d.spin.set(3 + i, 2 + (i % 3), 4 - i);
        d.resting = false;
      });
    } else {
      blastAge = 4;
      breachFire.update(4);
      restDebris();
    }
    syncPieces();
    return breached;
  }

  /** Puts the charge on its cart at the start point (shown), or takes it away. */
  function resetCharge(shown = true) {
    chargeShown = Boolean(shown);
    chargePhase = chargeShown ? 'armed' : 'idle';
    phaseAge = 0;
    chargeX = FINALE.charge.x;
    pushing = false;
    chargeRoot.position.set(chargeX, DY, FINALE.charge.z);
    chargeRoot.rotation.set(0, 0, 0);
    if (!chargeShown) resetCutter();
    placeChargeCollider();
    syncPieces();
  }

  /** After the payoff: charge used up, cutter at the bottom. */
  function setSpent() {
    chargeShown = true;
    chargePhase = 'spent';
    cutterGone = true;
    cutterFire.update(-1);
    placeChargeCollider();
    syncPieces();
  }

  /** The outro's last look out of the breach: the cutter still afloat enough to burn. */
  function setWreck(shown) {
    wreckAge = shown ? 8 : -1;
    if (shown) {
      cutterRoot.position.set(cutterPivot.x, cutterPivot.y - 1.6, cutterPivot.z);
      cutterRoot.rotation.set(0.05, 0, -0.16);
      cutterFire.update(wreckAge);
    } else {
      cutterFire.update(-1);
    }
    syncPieces();
  }

  function launch() {
    chargePhase = 'falling';
    phaseAge = 0;
    pushing = false;
    fallVel.set(1.35, 0.6, 0);
    placeChargeCollider();
  }

  /**
   * Holt shoves the charge by walking into its west face (any device: stick, keys or touch).
   * Returns true while it is moving.
   */
  function updatePush(dt, player, timeline) {
    pushing = false;
    if (chargePhase !== 'armed' || !chargeShown || timeline !== 1 || !player || dt <= 0) return false;
    const C = FINALE.charge;
    const p = player.pos;
    if (p.y < DY - 0.5 || p.y > DY + 1.2) return false;
    if (Math.abs(p.z - C.z) > C.halfZ + PLAYER_RADIUS + 0.12) return false;
    const gap = chargeX - C.halfX - (p.x + PLAYER_RADIUS);
    if (gap > 0.16 || gap < -0.6) return false;
    const intent = player.wish?.x ?? 0;
    if (intent < 0.3) return false;
    chargeX += FINALE.pushSpeed * Math.min(1, intent / 0.8) * dt;
    pushing = true;
    chargeRoot.position.x = chargeX;
    // A heavy cart: it shudders on the deck plates as it goes.
    chargeRoot.rotation.x = Math.sin(chargeX * 9.0) * 0.012;
    if (chargeX >= C.launchX) launch();
    else placeChargeCollider();
    return true;
  }

  /** Blows the charge where it stands (the timer ran out). */
  function detonateInPlace() {
    if (chargePhase !== 'armed') return null;
    chargePhase = 'spent';
    placeChargeCollider();
    syncPieces();
    return chargeRoot.position.clone().setY(DY + 0.6);
  }

  function tick(dt) {
    if (dt <= 0) return;
    if (blastAge >= 0) {
      blastAge += dt;
      breachFire.update(blastAge);
      for (const d of debris) {
        if (d.resting) continue;
        d.vel.y -= 9.8 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
        d.mesh.rotation.x += d.spin.x * dt;
        d.mesh.rotation.y += d.spin.y * dt;
        d.mesh.rotation.z += d.spin.z * dt;
        const floor = d.mesh.position.x > 107.4 ? DY : 0;
        if (d.mesh.position.y < floor + d.size * 0.3) {
          d.mesh.position.y = floor + d.size * 0.3;
          d.vel.multiplyScalar(0.35);
          d.vel.y = Math.abs(d.vel.y) * 0.3;
          if (Math.hypot(d.vel.x, d.vel.y, d.vel.z) < 0.4) d.resting = true;
        }
      }
    }
    // Warning lamp: a slow blink that quickens once it is moving or over the edge.
    lampClock += dt;
    if (chargeGroup.visible) {
      const rate = chargePhase === 'armed' ? (pushing ? 3.2 : 1.6) : 6.0;
      lamp.visible = (lampClock * rate) % 1 < 0.45;
    }
    if (chargePhase === 'falling') {
      phaseAge += dt;
      fallVel.y -= FALL_GRAVITY * dt;
      chargeRoot.position.addScaledVector(fallVel, dt);
      chargeRoot.rotation.z = Math.max(-1.7, chargeRoot.rotation.z - dt * 2.6);
      if (chargeRoot.position.x > FINALE.landing.x) chargeRoot.position.x = FINALE.landing.x;
      if (chargeRoot.position.y <= FINALE.landing.y) {
        chargeRoot.position.y = FINALE.landing.y;
        chargeRoot.rotation.z = -1.5;
        chargePhase = 'landed';
        phaseAge = 0;
      }
    } else if (chargePhase === 'landed') {
      phaseAge += dt;
      if (phaseAge >= LANDED_HOLD) {
        chargePhase = 'detonated';
        phaseAge = 0;
        cutterAge = 0;
        syncPieces();
      }
    } else if (chargePhase === 'detonated') {
      phaseAge += dt;
    }
    if (wreckAge >= 0) {
      wreckAge += dt;
      cutterFire.update(wreckAge);
    } else if (cutterAge >= 0 && !cutterGone) {
      cutterAge += dt;
      cutterFire.update(cutterAge);
      // Settles by the stern, rolls away from the stack and goes under.
      const k = Math.min(1, Math.max(0, (cutterAge - 1.2) / SINK_SECONDS));
      const e = k * k;
      cutterRoot.position.y = cutterPivot.y - e * 9.5 - Math.sin(cutterAge * 1.7) * 0.06 * (1 - k);
      cutterRoot.rotation.z = -e * 0.42;
      cutterRoot.rotation.x = e * 0.16;
      if (k >= 1) {
        cutterGone = true;
        cutterFire.update(-1);
        syncPieces();
      }
    }
  }

  function getChargePosition(out = new THREE.Vector3()) {
    return out.copy(chargeRoot.position).setY(chargeRoot.position.y + 0.6);
  }

  function dispose() {
    if (plugCollider) collisionNow.removeBox(plugCollider);
    if (chargeCollider) collisionNow.removeBox(chargeCollider);
    for (const m of meshes) m.geometry.dispose();
    debrisGeom.dispose();
    lampGeom.dispose();
    lampMat.dispose();
    breachFire.dispose();
    cutterFire.dispose();
    for (const g of groups) parent.remove(g);
  }

  /** Warmup: show every piece so its shaders compile on the loading screen. */
  function setWarmupVisible(visible) {
    if (visible) {
      for (const g of groups) g.visible = true;
      breachFire.update(0.2);
      cutterFire.update(0.2);
    } else {
      breachFire.update(blastAge);
      cutterFire.update(cutterAge >= 0 && !cutterGone ? cutterAge : -1);
      syncPieces();
    }
  }

  resetCharge(false);
  setBreached(false);

  return {
    setBreached,
    resetCharge,
    setSpent,
    updatePush,
    detonateInPlace,
    getChargePosition,
    setWarmupVisible,
    tick,
    dispose,
    get breached() {
      return breached;
    },
    get chargePhase() {
      return chargePhase;
    },
    get chargeX() {
      return chargeX;
    },
    get pushing() {
      return pushing;
    },
    setWreck,
    get cutterAge() {
      return cutterAge;
    },
    get cutterGone() {
      return cutterGone;
    },
    get blastAge() {
      return blastAge;
    },
    breachCenter: new THREE.Vector3(B.x, (B.y0 + B.y1) / 2, (B.z0 + B.z1) / 2),
  };
}
