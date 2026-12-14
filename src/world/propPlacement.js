/**
 * Placement table for the Blender level dressing (unit C).
 *
 * Collision rule, enforced by scripts/verify-level-dressing.mjs: an entry without `solid` is either flat
 * on the floor, overhead, or hugs an existing wall closer than the player capsule can get. Everything
 * else is `solid` and gets one AABB from its bounds, away from routes, spawns and cover.
 */
const PI = Math.PI;
export const NOW = 1;
export const THEN = 0;

const out = [];
const put = (era, prop, x, y, z, yaw = 0, opts = {}) => out.push({ era, prop, x, y, z, yaw, ...opts });
const solid = { solid: true };

// Wall yaws: N faces +Z, S faces -Z, W faces +X, E faces -X.
const N = 0, S = PI, W = PI / 2, E = -PI / 2;

// --- NOW ration line atrium (walls x -43 / -29, z -10 / 8, ceiling 6, deck at 3.2 along the north wall) ---
put(NOW, 'pipe_cluster', -43, 0, 5.2, W);
for (const z of [-7.8, 5.2]) put(NOW, 'pipe_cluster', -29, 0, z, E);
for (const x of [-41.4, -38.3, -31.2]) put(NOW, 'cable_tray', x, 0, 8, S);
put(NOW, 'fuse_box', -36.9, 0, 8, S);
for (const x of [-36.6, -32.6]) put(NOW, 'fuse_box', x, 0, -10, N);
for (const x of [-40.4, -31.6]) put(NOW, 'wall_conduit', x, 0, -10, N);
for (const x of [-39.4, -35.2]) put(NOW, 'vent_grille', x, 2.6, -10, N);
put(NOW, 'wall_lamp', -41.0, 0, 8, S);
put(NOW, 'wall_lamp', -40.6, 2.8, -10, N);
put(NOW, 'wall_lamp', -29, 0, -3.2, E);
put(NOW, 'extinguisher', -29, 0, 3.2, E);
put(NOW, 'sign_board', -43, -0.1, 2.9, W);
for (const [x, z] of [[-40.6, 1.75], [-35.2, -1.8], [-37.0, 3.2], [-30.2, 1.9]]) put(NOW, 'litter', x, 0.002, z, x);
for (const [x, z] of [[-38.6, 2.4], [-31.2, -1.5]]) put(NOW, 'rubble', x, 0, z, 0.3, { detail: false });
put(NOW, 'barred_opening', -39.5, 4.2, 8, S, { detail: false });
put(NOW, 'barred_opening', -37.5, 4.8, -10, N, { detail: false });
put(NOW, 'breach_rim', -38.5, 6, 1.5, 0.4, { scale: 0.8, detail: false });
put(NOW, 'breach_rim', -31.5, 6, -0.5, 2.1, { scale: 0.75, detail: false });

// --- NOW second hall (walls z = +/-2.5) and sealed vestibule (walls z = +/-5, ceiling 3.2) ---
put(NOW, 'wall_conduit', -27.6, 0, -2.5, N);
put(NOW, 'extinguisher', -26.4, 0, -2.5, N);
put(NOW, 'wall_lamp', -27.0, 0, 2.5, S);
put(NOW, 'pipe_cluster', -22.8, 0, -5, N);
put(NOW, 'cable_tray', -22.8, 0, 5, S);
put(NOW, 'fuse_box', -24.4, 0, 5, S);
put(NOW, 'vent_grille', -24.3, 0, -5, N);
for (const [x, z] of [[-26.2, 1.8], [-22.4, -2.2]]) put(NOW, 'litter', x, 0.002, z, x);

// --- NOW Merrow block (walls: north z = -10.2, south z = 9.4, west x = -18.2, east x = 17.6) ---
put(NOW, 'wreck_truck', -14.6, 0.16, 7.75, 0.03, { solid: true, detail: false });
put(NOW, 'wreck_car', -17.1, 0, -3.7, PI / 2, { solid: true, detail: false });
put(NOW, 'wreck_flyer', 15.62, 0.16, 7.9, 0.12, { solid: true, detail: false });
put(NOW, 'barrel_cluster', -10.2, 0.16, 8.3, 0.4, solid);
put(NOW, 'pallet_stack', -6.0, 0.16, 8.35, 0.05, solid);
put(NOW, 'crate_stack', -2.5, 0.16, 8.55, PI, solid);
put(NOW, 'sack_pile', -8.9, 0.16, 9.1, PI, solid);
put(NOW, 'barrel_cluster', 16.6, 0, -5.2, 1.9, solid);
put(NOW, 'crate_stack', -5.8, 0.16, -9.6, 0, solid);
put(NOW, 'pallet_stack', -0.9, 0.16, -9.55, 0.1, solid);
put(NOW, 'barrel', 2.6, 0.16, -9.75, 0, solid);
for (const x of [-15.4, -5.2, 3.8, 11.6]) put(NOW, 'drain_pipe', x, 0, -10.2, N);
for (const x of [-15.2, -10.4, -1.6, 3.0, 12.6]) put(NOW, 'ac_unit', x, x > 0 ? 0.5 : 1.3, 9.06, S);
for (const x of [-14.0, -4.8, 4.0, 12.0]) put(NOW, 'vent_duct', x, 0.5, 9.06, S);
for (const x of [-7.0, 8.0, 11.4]) put(NOW, 'fuse_box', x, 0.16, 9.06, S);
for (const x of [-4.6, 0.2, 13.4]) put(NOW, 'locker_bank', x, 0.16, -10.2, N);
for (const x of [-14.8, -0.4, 4.6, 15.6]) put(NOW, 'sign_board', x, 0.35, -10.2, N);
for (const x of [-14.4, -5.4, 3.2, 12.2]) put(NOW, 'pipe_cluster', x, 1.3, -10.2, N);
for (const z of [-8.4, -5.4, 5.2, 8.0]) put(NOW, 'cable_tray', -18.2, 0.6, z, W);
for (const z of [-7.6, 7.4]) put(NOW, 'wall_conduit', -18.2, 0, z, W);
for (const z of [-8.6, -4.8, 6.4]) put(NOW, 'vent_grille', 17.6, 0.3, z, E);
for (const z of [-7.0, 5.2]) put(NOW, 'extinguisher', 17.6, 0, z, E);
for (const z of [-6.4, -0.4, 6.6]) put(NOW, 'wall_lamp', -18.2, 0.8, z, W);
for (const [x, z] of [[-16.6, 3.6], [-9.0, -5.2], [-2.0, 7.0], [2.0, -4.4], [8.6, 3.9], [15.0, -1.6], [6.5, -9.2], [-12.0, -0.6]]) {
  put(NOW, 'litter', x, Math.abs(z) > 6.2 ? 0.162 : 0.002, z, x + z);
}
for (const [x, z] of [[-16.8, 2.4], [-7.4, -4.6], [3.6, 7.6], [9.4, -6.0], [16.4, 2.2], [-12.0, 1.4]]) {
  put(NOW, 'rubble', x, Math.abs(z) > 6.2 ? 0.16 : 0, z, x);
}
put(NOW, 'breach_rim', -7.0, 14.0, 1.0, 0.2, { scale: 2.6, detail: false });
put(NOW, 'breach_rim', 6.0, 14.0, 4.4, 1.7, { scale: 2.0, detail: false });
put(NOW, 'breach_rim', 12.6, 14.0, -2.6, 2.9, { scale: 2.3, detail: false });

// --- NOW scrubber vestibule ---
put(NOW, 'locker_bank', 23.4, 0, -3.4, N);
put(NOW, 'pipe_cluster', 22.4, 0.6, 4.2, S);
put(NOW, 'fuse_box', 24.6, 0, 4.2, S);

// --- THEN market (dressing only: the old city, lived in) ---
for (const x of [-16.4, -9.4, -2.6, 4.4, 12.2, 16.6]) put(THEN, 'market_pots', x, 0.16, -10.04, N);
for (const x of [-17.0, -2.8, 3.4, 17.4]) put(THEN, 'market_pots', x, 0.16, 9.23, S);
for (const x of [-12.6, 0.0, 12.6]) put(THEN, 'lantern_string', x, 0.2, 8.4, 0, { detail: false });
for (const x of [-10.0, 6.0]) put(THEN, 'lantern_string', x, 0.9, -1.0, PI / 2);
for (const x of [-13.0, -4.4, 8.4]) put(THEN, 'drain_pipe', x, 0, -10.2, N);
for (const x of [-7.4, 9.4]) put(THEN, 'wall_lamp', x, 0.4, -10.14, N);
put(THEN, 'sack_pile', -13.4, 0.16, -9.7, 0, solid);
put(THEN, 'crate_stack', 1.6, 0.16, 8.86, PI, solid);
put(THEN, 'handcart', -12.6, 0.16, 8.75, PI, solid);
for (const [x, z] of [[-8.0, 2.2], [3.0, -2.6], [13.0, 7.3]]) put(THEN, 'litter', x, z > 6.2 ? 0.162 : 0.002, z, x);

export const PROP_PLACEMENTS = Object.freeze(out);

/** Ceiling / lid openings the storm comes through (x, y of the opening, z, radius). */
export const RIFTS = Object.freeze([
  { x: -38.5, y: 5.99, z: 1.5, r: 0.8 },
  { x: -31.5, y: 5.99, z: -0.5, r: 0.75 },
  { x: -7.0, y: 13.9, z: 1.0, r: 2.6 },
  { x: 6.0, y: 13.9, z: 4.4, r: 2.0 },
  { x: 12.6, y: 13.9, z: -2.6, r: 2.3 },
]);

/** Barred wall openings (center, yaw) that show the storm and a fire burning outside. */
export const WINDOWS = Object.freeze([
  { x: -39.5, y: 4.2, z: 7.99, yaw: S },
  { x: -37.5, y: 4.8, z: -9.99, yaw: N },
]);

/** Fire and smoke emitters sit on the wrecks. */
export const FIRES = Object.freeze([
  { x: -13.2, y: 1.45, z: 7.7, size: 1.1 },
  { x: -15.8, y: 1.35, z: 7.8, size: 0.8 },
  { x: -17.1, y: 0.95, z: -4.6, size: 0.75 },
  { x: 15.6, y: 1.35, z: 7.9, size: 0.95 },
]);

export const PUDDLES = Object.freeze([
  [-38.5, 0, 1.5, 1.5], [-31.5, 0, -0.5, 1.4], [-36.0, 0, -0.7, 0.9], [-23.0, 0, 0.6, 1.1],
  [-7.0, 0, 1.0, 3.2], [-12.5, 0, -3.6, 2.0], [-2.0, 0, -4.2, 1.7], [-14.2, 0.16, 7.0, 1.6],
  [6.0, 0, 4.4, 2.6], [12.6, 0, -2.6, 2.9], [9.0, 0, -0.4, 1.4], [15.0, 0.16, 7.2, 1.5],
]);
