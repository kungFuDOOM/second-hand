/**
 * LEVEL 6 OUTRO, FIRST PASSENGER. About 39 s. Scene data for director.js, registered in scenes.js.
 *
 * The Jackal has come down on the crown of the Harbour Bridge in 2411. Holt and Okafor get out, and it reaches Okafor
 * that he is standing here too: nobody ever crossed with Holt before. He has never seen a sky. Then Holt takes them
 * back, the bridge is the dead spine again, and at the end of it is the door of Block 17. Okafor says nothing more.
 *
 * Hooks for the mission: to_then, jackal_show, to_now, block_door. All marks are on the deck, y 0, local x 3026 to 3083.
 */
import { ORIGIN_X } from '../world/transit/layout.js';

const at = (x, y, z) => [ORIGIN_X + x, y, z];
const EAST = Math.PI / 2; // actors face (sin yaw, cos yaw)
const NORTH = Math.PI; // to the -Z parapet, the harbour side

/** Where the Jackal stands through the whole scene. */
export const OUTRO_JACKAL = Object.freeze({ x: ORIGIN_X + 3036, z: 0 });

const FACES = 5.0;
const CITY = 10.4;
const LID = 17.8;
const CUFF = 21.6;
export const OUTRO_CROSS = 24.3;
const BLOCK = 26.6;
const DOOR = 29.2;
const WALK = 31.2;
const FRIEND = 35.3;
const END = 39.4;

const HOLT_RAIL = at(3036.2, 0, -6.1);
const OKAFOR_RAIL = at(3034.4, 0, -6.1);

/** One pooled light through part of the scene: [from t, lamp], each held until the next. */
const lamps = (slot, end, steps) => steps.map(([t, lamp], i) => ({ t, name: 'lamp', slot, dur: (steps[i + 1]?.[0] ?? end) - t, ...lamp }));

export const L6_OUTRO = {
  id: 'l6_outro',
  handoff: 'fade',
  music: 'rimQuiet',
  fadeOut: 0.8,
  shots: [
    // 1. In front of the Jackal, into the sun. Two men get out of it.
    {
      dur: FACES,
      cam: {
        pos: [at(3043.6, 0.6, 3.5), at(3042.6, 1.15, 2.9)],
        look: [at(3036, 1.2, -0.8), at(3035.4, 1.4, -2.2)],
        fov: [46, 38],
        roll: [0.04, 0],
        ease: 'out',
        sway: 0.012,
      },
    },
    // 2. From outside the parapet: Okafor's face, and it reaches him.
    {
      dur: CITY - FACES,
      cam: {
        pos: [at(3032.7, 1.7, -8.7), at(3033.2, 1.72, -8.4)],
        look: [at(3034.5, 1.6, -6.1), at(3034.5, 1.62, -6.1)],
        fov: [38, 30],
        roll: [-0.02, 0.01],
        sway: 0.007,
      },
    },
    // 3. The two of them, small, with everything in front of them. A long silence.
    {
      dur: LID - CITY,
      cam: {
        pos: [at(3040.6, 1.45, -2.4), at(3042.4, 2.5, -0.9)],
        look: [at(3034.4, 1.8, -7.4), at(3033.4, 3.0, -9.4)],
        fov: [44, 56],
        ease: 'inOut',
        sway: 0.01,
      },
    },
    // 4. Along the parapet, past Holt to Okafor.
    {
      dur: CUFF - LID,
      cam: {
        pos: [at(3038.5, 1.62, -6.75), at(3038.2, 1.62, -6.65)],
        look: [at(3035.4, 1.55, -6.0), at(3035.4, 1.58, -6.0)],
        fov: [40, 33],
        roll: [0.02, 0],
        sway: 0.006,
      },
    },
    // 5. The cuff. The shot does not cut when they cross: the gold goes out around them.
    {
      dur: BLOCK - CUFF,
      cam: {
        pos: [at(3040.2, 1.4, -3.1), at(3039.0, 1.42, -3.6)],
        look: [at(3035.5, 1.35, -6.0), at(3035.5, 1.4, -6.0)],
        fov: [42, 36],
        roll: [0, 0.02],
        sway: 0.008,
      },
    },
    // 6. 2650. The end of the spine: past the Jackal to the wall of Block 17, and a door in it.
    {
      dur: WALK - BLOCK,
      cam: {
        pos: [at(3031.4, 1.0, -3.6), at(3032.6, 1.2, -3.2)],
        look: [at(3060, 2.3, -0.6), at(3070, 2.4, -0.3)],
        fov: [48, 34],
        roll: [-0.03, 0],
        ease: 'inOut',
        sway: 0.012,
      },
    },
    // 7. From the doorway: Holt first, Okafor a step behind him.
    {
      dur: FRIEND - WALK,
      cam: {
        pos: [at(3081.4, 1.75, 1.0), at(3080.4, 1.68, 0.8)],
        look: [at(3070, 1.3, 0), at(3071, 1.4, 0.1)],
        fov: [38, 31],
        roll: [0.02, 0],
        sway: 0.008,
      },
    },
    // 8. Okafor has stopped. He is looking at the roof.
    {
      dur: END - FRIEND,
      cam: {
        pos: [at(3076.6, 1.55, 0.1), at(3076.2, 1.58, 0.25)],
        look: [at(3074.4, 1.66, 1.1), at(3074.4, 1.7, 1.1)],
        fov: [36, 27],
        roll: [-0.02, 0],
        sway: 0.005,
      },
    },
  ],
  actors: [
    { id: 'holt', variant: 'holt', at: at(3036.5, 0, -1.75), yaw: NORTH, clip: 'Idle_Gun' },
    { id: 'okafor', variant: 'okafor', at: at(3033.3, 0, -1.6), yaw: NORTH, clip: 'Idle_Gun' },
  ],
  cues: [
    { t: 0.5, type: 'move', id: 'okafor', path: [at(3034.0, 0, -4.4)], speed: 0.95, clip: 'Walk', after: 'Idle_Gun' },
    { t: 1.3, type: 'move', id: 'holt', path: [at(3036.4, 0, -4.2)], speed: 1.05, clip: 'Walk', after: 'Idle_Gun' },
    // At the rail.
    { t: FACES, type: 'spawn', id: 'okafor', variant: 'okafor', at: OKAFOR_RAIL, yaw: NORTH, pose: 'atRail' },
    { t: FACES, type: 'spawn', id: 'holt', variant: 'holt', at: HOLT_RAIL, yaw: NORTH, pose: 'standing' },
    { t: 7.0, type: 'pose', id: 'okafor', pose: 'gazeUp', dur: 1.8 },
    { t: 15.6, type: 'pose', id: 'okafor', pose: 'atRail', dur: 1.6 },
    { t: 17.0, type: 'pose', id: 'holt', pose: 'aside', dur: 1.0 },
    // Holt raises his wrist.
    { t: CUFF, type: 'pose', id: 'holt', pose: 'standing', dur: 0.6 },
    { t: CUFF + 0.9, type: 'pose', id: 'holt', pose: 'cuff', dur: 1.0 },
    { t: OUTRO_CROSS + 0.4, type: 'pose', id: 'okafor', pose: 'gazeUp', dur: 0.9 },
    // The walk to the door.
    { t: BLOCK, type: 'spawn', id: 'holt', variant: 'holt', at: at(3039.6, 0, -1.5), yaw: EAST, clip: 'Walk' },
    { t: BLOCK, type: 'move', id: 'holt', path: [at(3046, 0, -0.9)], speed: 1.3, clip: 'Walk', after: 'Idle_Gun' },
    { t: BLOCK, type: 'spawn', id: 'okafor', variant: 'okafor', at: at(3037.4, 0, -2.4), yaw: EAST, clip: 'Idle_Gun' },
    { t: BLOCK + 0.8, type: 'move', id: 'okafor', path: [at(3041.6, 0, -2.0)], speed: 1.1, clip: 'Walk', after: 'Idle_Gun' },
    { t: WALK, type: 'spawn', id: 'holt', variant: 'holt', at: at(3070.6, 0, -0.7), yaw: EAST, clip: 'Walk' },
    { t: WALK, type: 'move', id: 'holt', path: [at(3076.0, 0, -0.9)], speed: 1.3, clip: 'Walk', after: 'Idle_Gun' },
    { t: WALK, type: 'spawn', id: 'okafor', variant: 'okafor', at: at(3069.4, 0, 1.1), yaw: EAST, clip: 'Walk' },
    { t: WALK, type: 'move', id: 'okafor', path: [at(3074.4, 0, 1.1)], speed: 1.25, clip: 'Walk', after: 'Idle_Gun' },
    { t: FRIEND, type: 'spawn', id: 'okafor', variant: 'okafor', at: at(3074.4, 0, 1.1), yaw: EAST, pose: 'standing' },
    { t: FRIEND + 0.7, type: 'pose', id: 'okafor', pose: 'gazeUp', dur: 1.7 },
  ],
  subtitles: [
    { t: 5.7, dur: 4.0, speaker: 'CPL OKAFOR', voice: 'l6_outro_okafor_01', text: 'You always go alone, Sarge. So how am I standing here?' },
    { t: 14.0, dur: 2.6, speaker: 'CPL OKAFOR', voice: 'l6_outro_okafor_02', text: "That's where we're from?" },
    { t: 18.6, dur: 2.2, speaker: 'SGT HOLT', voice: 'l6_outro_holt_01', text: 'Before the lid.' },
    { t: 30.0, dur: 4.6, speaker: 'NELL PRYCE', voice: 'l6_outro_nell_01', text: "Vaughn Holt. The whole Arc says you're a danger. Wipe your feet." },
    { t: 35.7, dur: 2.8, speaker: 'NELL PRYCE', voice: 'l6_outro_nell_02', text: "And what's the matter with your friend?" },
  ],
  sfx: [
    { t: OUTRO_CROSS, name: 'temporalBreach', volume: 0.55 },
    { t: OUTRO_CROSS + 0.9, name: 'tick' },
    { t: DOOR, name: 'bulkheadSlam', volume: 0.45, at: at(3084, 1.7, 0) },
  ],
  events: [
    { t: 0, name: 'hook', id: 'to_then' },
    { t: 0, name: 'hook', id: 'jackal_show' },
    { t: 0.1, name: 'shake', trauma: 0.4 },
    { t: OUTRO_CROSS, name: 'hook', id: 'to_now' },
    { t: OUTRO_CROSS, name: 'flash', color: '#bfeaff', strength: 0.5, dur: 0.7, bloom: 1.1, vignette: 0.7 },
    { t: OUTRO_CROSS, name: 'shake', trauma: 0.7 },
    { t: DOOR, name: 'hook', id: 'block_door' },
    { t: DOOR + 0.1, name: 'shake', trauma: 0.25 },
    { t: FRIEND, name: 'music', state: 'off', fade: END - FRIEND },
    // 2411 needs one light: the sun off the water, on their faces.
    ...lamps(2, OUTRO_CROSS, [
      [FACES, { at: at(3032.6, 2.1, -9.0), color: '#ffc98a', intensity: 26, distance: 9 }],
      [CITY, { at: at(3037.4, 2.6, -8.6), color: '#ffb870', intensity: 22, distance: 10 }],
      [LID, { at: at(3037.4, 1.9, -8.2), color: '#ffc98a', intensity: 20, distance: 8 }],
    ]),
    // 2650: a red beacon, the Jackal's lamps, and then the light out of the door.
    ...lamps(1, END, [
      [OUTRO_CROSS, { at: at(3033.0, 3.6, -5.2), color: '#ff3418', intensity: 46, distance: 12, shape: 'alarm' }],
      [BLOCK, { at: at(3046, 4.4, 4.8), color: '#ff3418', intensity: 90, distance: 18, shape: 'alarm' }],
      [WALK, { at: at(3068, 3.4, -3.8), color: '#ff3418', intensity: 60, distance: 13, shape: 'alarm' }],
    ]),
    ...lamps(2, END, [
      [OUTRO_CROSS, { at: at(3038.8, 1.9, -4.2), color: '#a9d8ff', intensity: 14, distance: 8 }],
      [BLOCK, { at: at(3041.8, 1.3, 0), color: '#e6efff', intensity: 60, distance: 17 }],
      [WALK, { at: at(3079.6, 2.3, 0.2), color: '#ffc888', intensity: 70, distance: 15 }],
      [FRIEND, { at: at(3077.8, 2.2, 0.4), color: '#ffc888', intensity: 22, distance: 8 }],
    ]),
    ...lamps(3, END, [
      [DOOR, { at: at(3081.6, 2.5, 0), color: '#ffbe78', intensity: 210, distance: 24 }],
      [FRIEND, { at: at(3073.0, 2.7, 2.6), color: '#8fc4ff', intensity: 16, distance: 7 }],
    ]),
  ],
  titles: [{ t: 36.8, dur: 2.3, style: 'sting', title: 'BLOCK 17', place: 'TO BE CONTINUED' }],
};
