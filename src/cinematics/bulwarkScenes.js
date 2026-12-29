/**
 * LEVEL 7, the two scenes of BULWARK. Scene data for director.js, registered in scenes.js.
 *
 * 8a LANTERN NIGHT (l7_intro, 40 s). 8 October 2411: the harbour, the band, the lanterns going up. One rail shot down the
 * middle of the street, and in the middle of it the cuff fires: the same street is a sealed canyon and a Bulwark is
 * walking up it. Hands back to the player on the terrace of Block 17 with a camera blend.
 *
 * 8c IN FRONT OF EVERYONE (l7_outro, 42 s). Starts after the press the player makes: Holt is in 2411, in the crowd, and
 * goes back to 2650 in front of the guns, the cameras and every window. The lanterns stay with him.
 *
 * Hooks for the mission: to_then, to_now, bulwark_enter, wreck_show, lanterns_now, crowd_hush, windows_up.
 */
import { ORIGIN_X, SPAWNS } from '../world/bulwark/layout.js';

const at = (x, y, z) => [ORIGIN_X + x, y, z];
const EAST = Math.PI / 2; // actors face (sin yaw, cos yaw)
const WEST = -Math.PI / 2;
/** One pooled light through part of the scene: [from t, lamp], each held until the next. */
const lamps = (slot, end, steps) =>
  steps.flatMap(([t, lamp], i) => (lamp ? [{ t, name: 'lamp', slot, dur: (steps[i + 1]?.[0] ?? end) - t, ...lamp }] : []));

// ---------------------------------------------------------------------------------------------
// 8a. LANTERN NIGHT
// ---------------------------------------------------------------------------------------------
const BAND = 7.4;
const RISE = 14.0;
const RAIL = 21.0;
export const INTRO_CROSS = 24.6;
const CANYON = 28.4;
const TERRACE = 34.2;
const INTRO_END = 40;

export const L7_INTRO = {
  id: 'l7_intro',
  handoff: 'blend',
  music: 'cutscene',
  fadeIn: 1.4,
  shots: [
    // 1. In from the harbour, over the lit boats, to the quay and the street behind it.
    {
      dur: BAND,
      cam: {
        pos: [at(92, 0.9, 58), at(82, 2.6, 46), at(74, 6.4, 36)],
        look: [at(66, 3.5, 20), at(62, 5, 8), at(58, 7, -6)],
        fov: [40, 48], ease: 'inOut', sway: 0.012,
      },
    },
    // 2. The bandstand, from the front row.
    {
      dur: RISE - BAND,
      cam: {
        pos: [at(36.4, 1.35, 16.4), at(34.2, 1.75, 14.6)],
        look: [at(27, 2.0, 10.6), at(26.4, 2.2, 10.4)],
        fov: [44, 38], roll: [0.02, -0.01], sway: 0.014,
      },
    },
    // 3. A lantern goes up past the tower. Ines is somewhere under it.
    {
      dur: RAIL - RISE,
      cam: {
        pos: [at(50.6, 1.55, 0.6), at(50.9, 1.7, 0.2), at(51.4, 2.2, -0.6)],
        look: [at(58, 2.2, -9), at(59, 8, -10), at(60, 17, -10)],
        fov: [42, 50], ease: 'inOut', sway: 0.01,
      },
    },
    // 4. Down the middle of the street. The cuff fires in the middle of the shot and the shot does not cut.
    {
      dur: CANYON - RAIL,
      cam: {
        pos: [at(33, 4.4, 1.5), at(39, 3.4, 0.8), at(45, 2.4, 0)],
        look: [at(90, 4.0, 0), at(96, 7.5, 0), at(104, 11.5, 0)],
        fov: [56, 50], sway: 0.016,
      },
    },
    // 5. Under it. Six legs, one deck, and the light behind it.
    {
      dur: TERRACE - CANYON,
      cam: {
        pos: [at(80.6, 0.8, 17.6), at(79.4, 1.05, 16.2)],
        look: [at(108, 9.5, -1), at(104, 11.5, 0)],
        fov: [58, 52], roll: [-0.05, -0.02], sway: 0.022,
      },
    },
    // 6. Back to the terrace of Block 17, and this one ends where the player stands.
    {
      dur: INTRO_END - TERRACE,
      cam: {
        pos: [at(18.6, 8.4, -21.4), at(12.4, 7.9, -23.8), at(9.2, 7.72, -25)],
        look: [at(90, 13, -3), at(84, 12, -5), at(70, 9.5, -9)],
        fov: [44, 58], ease: 'inOut', sway: 0.01,
      },
    },
  ],
  actors: [],
  cues: [],
  subtitles: [
    { t: 15.4, dur: 4.4, speaker: 'INES MOREAU', voice: 'l7_intro_ines_01', text: 'One lantern for everybody you mean to come home to.' },
    { t: 30.4, dur: 4.8, speaker: 'NELL PRYCE', voice: 'l7_intro_nell_01', text: "They're foaming the doors shut. My people are behind those doors." },
  ],
  sfx: [
    { t: INTRO_CROSS, name: 'temporalBreach', volume: 0.55 },
    { t: 38.4, name: 'bulkheadSlam', volume: 0.3, at: at(74, 1.8, -33) },
  ],
  events: [
    { t: 0, name: 'hook', id: 'to_then' },
    { t: INTRO_CROSS, name: 'hook', id: 'to_now' },
    { t: INTRO_CROSS, name: 'hook', id: 'bulwark_enter' },
    { t: INTRO_CROSS, name: 'flash', color: '#bfeaff', strength: 0.5, dur: 0.7, bloom: 1.1, vignette: 0.7 },
    { t: INTRO_CROSS, name: 'shake', trauma: 0.6 },
    ...lamps(2, INTRO_CROSS, [
      [BAND, { at: at(31.6, 3.0, 13.8), color: '#ffc078', intensity: 40, distance: 12 }],
      [RISE, { at: at(54, 2.6, -4), color: '#ffb45e', intensity: 34, distance: 12 }],
      [RAIL, null],
    ]),
  ],
  titles: [
    { t: 1.6, dur: 4.2, title: 'HARBOURSIDE', place: 'LANTERN NIGHT, 8 OCTOBER 2411' },
    { t: 35.4, dur: 3.4, title: 'THE COMMONS', place: 'RATION BLOCKS 15 TO 19, 2650' },
  ],
};

// ---------------------------------------------------------------------------------------------
// 8c. IN FRONT OF EVERYONE
// ---------------------------------------------------------------------------------------------
export const OUTRO_CROSS = 5.2;
const WINDOWS = 10.4;
const LINE = 17.0;
const GARRICK = 22.6;
const FRIEND = 28.2;
const WIDE = 34.6;
const OUTRO_END = 41.6;
const STAND = [SPAWNS.stand.x, 0, SPAWNS.stand.z];

export const L7_OUTRO = {
  id: 'l7_outro',
  handoff: 'fade',
  music: 'rimQuiet',
  fadeOut: 0.9,
  shots: [
    // 1. In front of him. The festival behind him, and then, in the same shot, the wreck.
    {
      dur: WINDOWS,
      cam: {
        pos: [at(88.4, 1.2, 1.9), at(87.2, 1.45, 1.4)],
        look: [at(82.6, 1.75, 0), at(82.8, 1.7, 0)],
        fov: [48, 38], roll: [0.02, 0], ease: 'inOut', sway: 0.008,
      },
    },
    // 2. Up the wall of Block 18: a window, and a window, and all of them.
    {
      dur: LINE - WINDOWS,
      cam: {
        pos: [at(76, 2.4, 4), at(77, 5.5, 1), at(79, 10, -4)],
        look: [at(66, 11, 34), at(68, 17, 34), at(76, 24, 34)],
        fov: [38, 56], ease: 'inOut', sway: 0.01,
      },
    },
    // 3. Along the line of the ASF. Nobody is aiming any more.
    {
      dur: GARRICK - LINE,
      cam: {
        pos: [at(95.0, 1.6, 9.4), at(94.8, 1.62, 6.2)],
        look: [at(98, 1.55, 1.5), at(98, 1.6, -2.5)],
        fov: [40, 34], roll: [-0.02, 0.01], sway: 0.008,
      },
    },
    // 4. Garrick, with the microphone still open.
    {
      dur: FRIEND - GARRICK,
      cam: {
        pos: [at(93.0, 1.6, 1.5), at(93.5, 1.64, 1.35)],
        look: [at(95.4, 1.66, 0.7), at(95.4, 1.68, 0.7)],
        fov: [38, 29], roll: [0.02, 0], sway: 0.005,
      },
    },
    // 5. Okafor comes up beside him.
    {
      dur: WIDE - FRIEND,
      cam: {
        pos: [at(85.8, 1.5, -2.5), at(85.5, 1.55, -2.1)],
        look: [at(82.6, 1.62, 0.6), at(82.6, 1.68, 0.7)],
        fov: [42, 34], roll: [-0.02, 0], sway: 0.007,
      },
    },
    // 6. Two men, a dead machine, every window lit, and the lanterns of 2411 over all of it.
    {
      dur: OUTRO_END - WIDE,
      cam: {
        pos: [at(92, 2.0, 3.5), at(101, 6, 6), at(112, 12, 9)],
        look: [at(80, 2.5, 0), at(76, 5, 0), at(70, 9, -1)],
        fov: [48, 58], ease: 'inOut', sway: 0.01,
      },
    },
  ],
  actors: [{ id: 'holt', variant: 'holt', at: STAND, yaw: EAST, pose: 'standing' }],
  cues: [
    { t: 1.0, type: 'pose', id: 'holt', pose: 'gazeUp', dur: 1.6 },
    { t: 3.4, type: 'pose', id: 'holt', pose: 'cuff', dur: 1.0 },
    { t: OUTRO_CROSS + 1.4, type: 'pose', id: 'holt', pose: 'standing', dur: 1.2 },
    { t: LINE, type: 'spawn', id: 'a1', variant: 'asf', at: at(98.0, 0, 4.4), yaw: WEST, clip: 'Idle_Gun' },
    { t: LINE, type: 'spawn', id: 'a2', variant: 'asf', at: at(98.3, 0, 1.6), yaw: WEST, clip: 'Idle_Gun' },
    { t: LINE, type: 'spawn', id: 'a3', variant: 'asf', at: at(97.9, 0, -1.4), yaw: WEST, clip: 'Idle_Gun' },
    { t: LINE, type: 'spawn', id: 'a4', variant: 'asf', at: at(98.2, 0, -4.4), yaw: WEST, clip: 'Idle_Gun' },
    { t: LINE + 1.4, type: 'pose', id: 'a1', pose: 'gazeUp', dur: 1.6 },
    { t: LINE + 2.3, type: 'pose', id: 'a3', pose: 'gazeUp', dur: 1.9 },
    { t: LINE + 3.1, type: 'pose', id: 'a2', pose: 'standing', dur: 1.4 },
    { t: GARRICK, type: 'spawn', id: 'garrick', variant: 'garrick', at: at(95.4, 0, 0.7), yaw: WEST, pose: 'standing' },
    { t: GARRICK + 3.6, type: 'pose', id: 'garrick', pose: 'aside', dur: 1.3 },
    { t: FRIEND, type: 'spawn', id: 'okafor', variant: 'okafor', at: at(79.6, 0, 1.9), yaw: EAST, clip: 'Walk' },
    { t: FRIEND, type: 'move', id: 'okafor', path: [at(82.4, 0, 1.35)], speed: 1.3, clip: 'Walk', after: 'Idle_Gun' },
    { t: FRIEND + 4.0, type: 'pose', id: 'okafor', pose: 'gazeUp', dur: 1.5 },
  ],
  subtitles: [
    { t: 24.4, dur: 2.4, speaker: 'COL GARRICK', voice: 'l7_outro_garrick_01', text: 'Damn it, son.' },
    { t: 30.4, dur: 3.4, speaker: 'CPL OKAFOR', voice: 'l7_outro_okafor_01', text: 'They saw it. Sarge, they all saw it.' },
  ],
  sfx: [{ t: OUTRO_CROSS, name: 'temporalBreach', volume: 0.6 }],
  events: [
    { t: 0, name: 'hook', id: 'to_then' },
    { t: OUTRO_CROSS, name: 'hook', id: 'to_now' },
    { t: OUTRO_CROSS, name: 'hook', id: 'wreck_show' },
    { t: OUTRO_CROSS, name: 'hook', id: 'lanterns_now' },
    { t: OUTRO_CROSS, name: 'flash', color: '#ffe0b0', strength: 0.55, dur: 0.9, bloom: 1.2, vignette: 0.6 },
    { t: OUTRO_CROSS, name: 'shake', trauma: 0.55 },
    { t: OUTRO_CROSS + 0.4, name: 'hook', id: 'crowd_hush' },
    { t: WINDOWS + 0.6, name: 'hook', id: 'windows_up' },
    { t: WIDE + 3.4, name: 'music', state: 'off', fade: 3.4 },
    ...lamps(2, OUTRO_END, [
      [0, { at: at(86.4, 3.0, 2.8), color: '#ffbc70', intensity: 30, distance: 10 }],
      [WINDOWS, null],
      [LINE, { at: at(95.4, 3.0, 2.4), color: '#ffbc70', intensity: 32, distance: 11 }],
      [GARRICK, { at: at(93.6, 2.7, 2.7), color: '#ffbc70', intensity: 22, distance: 8 }],
      [FRIEND, { at: at(85.2, 2.8, 0.2), color: '#ffbc70', intensity: 24, distance: 9 }],
      [WIDE, { at: at(84.6, 4.4, 1.4), color: '#ffbc70', intensity: 60, distance: 16 }],
    ]),
    ...lamps(1, OUTRO_END, [
      [OUTRO_CROSS, { at: at(72, 4.4, 5), color: '#ff5a24', intensity: 120, distance: 20 }],
    ]),
  ],
  titles: [{ t: 38.0, dur: 2.8, style: 'sting', title: 'GARRICK', place: 'NEXT SHIFT' }],
};
