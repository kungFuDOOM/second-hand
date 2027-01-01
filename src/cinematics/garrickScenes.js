/**
 * LEVEL 8, the two locked scenes of GARRICK. Scene data for director.js, registered with the mission pack.
 *
 * THE OTHER HAND (l8_intro, 30 s). A recording: the Commons the night before, Holt at the rail, and then no Holt. On the
 * flash it is one picture of many on a wall of screens, and the camera draws back from it into the eyes of the man who is
 * watching. Hands back with a blend, so the hands that come up are the player's.
 *
 * OWEN (l8_outro, 35 s). The pilot's room. His father's last log, which stops in the middle of a sentence. Nobody says
 * anything about it. He loads the pistol.
 *
 * Between them is ORDER SEVEN (ORDER_SCENE below): no camera and no lock. The mission plays it in the room while the player
 * walks, and the lines come from where Hart stands.
 *
 * Hooks for the mission: feed_cross, log_play, log_cut, load_pistol.
 */
import { CONSOLE, DATE, HART, ORIGIN_X, SPAWNS } from '../world/garrick/layout.js';

const at = (x, y, z) => [ORIGIN_X + x, y, z];
const EAST = Math.PI / 2; // actors face (sin yaw, cos yaw)
const NORTH = Math.PI;
/** One pooled light through part of the scene: [from t, lamp], each held until the next. */
const lamps = (slot, end, steps) =>
  steps.flatMap(([t, lamp], i) => (lamp ? [{ t, name: 'lamp', slot, dur: (steps[i + 1]?.[0] ?? end) - t, ...lamp }] : []));

export const FEED_CROSS = 7.2;
const DESK = 16.4;
const INTRO_END = 30;
const S = SPAWNS.post;
const EYE = [S.x, 1.65, S.z];

export const L8_INTRO = {
  id: 'l8_intro',
  handoff: 'blend',
  music: 'rimQuiet',
  fadeIn: 0.5,
  shots: [
    // 1. The recording, full frame. Nobody is holding this camera.
    { dur: FEED_CROSS, cam: { pos: [at(20, 1.7, 140.4)], look: [at(20, 1.55, 150)], fov: [46, 42], sway: 0 } },
    // 2. The same picture on a screen, and the others round it.
    { dur: DESK - FEED_CROSS, cam: { pos: [at(16.28, 2.58, -9.5), at(16.5, 2.45, -8.2)], look: [at(16.28, 2.58, -10.8), at(16.5, 2.5, -10.8)], fov: [44, 52], ease: 'inOut', sway: 0.004 } },
    // 3. Back, and back, into the eyes of the man in front of it.
    { dur: INTRO_END - DESK, cam: { pos: [at(16.5, 2.45, -8.2), at(16.9, 1.95, -6.7), EYE], look: [at(16.5, 2.5, -10.8), at(16.8, 2.3, -10.8), at(17, 1.9, -10.8)], fov: [52, 68], ease: 'inOut', sway: 0.006 } },
  ],
  actors: [
    { id: 'holt', variant: 'holt', at: at(20, 0, 147.4), yaw: NORTH, pose: 'standing' },
    { id: 'g1', variant: 'asf', at: at(16.4, 0, 145.6), yaw: EAST, clip: 'Idle_Gun_Pointing' },
    { id: 'g2', variant: 'asf', at: at(23.8, 0, 146.0), yaw: -EAST, clip: 'Idle_Gun_Pointing' },
  ],
  cues: [
    { t: 2.6, type: 'pose', id: 'holt', pose: 'gazeUp', dur: 1.4 },
    { t: 5.2, type: 'pose', id: 'holt', pose: 'cuff', dur: 1.0 },
    { t: FEED_CROSS, type: 'despawn', id: 'holt' },
    { t: FEED_CROSS + 0.1, type: 'despawn', id: 'g1' },
    { t: FEED_CROSS + 0.1, type: 'despawn', id: 'g2' },
    { t: FEED_CROSS, type: 'spawn', id: 'brandt', variant: 'brandt', at: at(13, 0, -3.1), yaw: 0, clip: 'Idle_Gun' },
  ],
  subtitles: [
    { t: 8.6, dur: 5.6, speaker: 'SPC BRANDT', voice: 'l8_intro_brandt_01', text: 'Replay is up, Colonel. Frame by frame. He is there, and then he is not.' },
    { t: 14.8, dur: 4.8, speaker: 'COL GARRICK', voice: 'l8_intro_garrick_01', text: "I know what it looks like, Specialist. I'm wearing the other one." },
    { t: 20.2, dur: 4.8, speaker: 'SPC BRANDT', voice: 'l8_intro_brandt_02', text: 'Salvage crew in the LONGCASE lab, sir. They are after the tether rigs.' },
    { t: 25.6, dur: 3.6, speaker: 'COL GARRICK', voice: 'l8_intro_garrick_02', text: "Then I'll go myself. Keep the company here." },
  ],
  sfx: [],
  events: [
    { t: FEED_CROSS, name: 'hook', id: 'feed_cross' },
    { t: FEED_CROSS, name: 'flash', color: '#ffe0b0', strength: 0.55, dur: 0.6, bloom: 1.0, vignette: 0.6 },
    ...lamps(2, INTRO_END, [
      [0, { at: at(20, 4.4, 144.4), color: '#bfe2ff', intensity: 60, distance: 16 }],
      [FEED_CROSS, null],
    ]),
    ...lamps(1, INTRO_END, [
      [0, { at: at(24, 3.2, 150.5), color: '#ff8a3a', intensity: 34, distance: 14 }],
      [FEED_CROSS, null],
    ]),
  ],
  titles: [],
};

/** ORDER SEVEN: [line id, seconds into the scene]. Hart stands at the window and looks at him, wherever he goes. */
export const ORDER_SCENE = Object.freeze({
  id: 'l8_order',
  seconds: 50,
  at: Object.freeze({ x: HART.x, y: 1.6, z: HART.z }),
  lines: Object.freeze([['l8_order_hart_01', 4], ['l8_order_hart_02', 14.5], ['l8_order_garrick_01', 22], ['l8_order_hart_03', 30.5], ['l8_order_hart_04', 41.5]].map(Object.freeze)),
});

const PICTURE = 9.4;
const FACE = 17.4;
export const LOG_CUT = 21.6;
const LOAD = 26.4;
const OUTRO_END = 35;
const C = CONSOLE.x - ORIGIN_X;

export const L8_OUTRO = {
  id: 'l8_outro',
  handoff: 'fade',
  music: 'off',
  fadeIn: 0.5,
  fadeOut: 1.1,
  shots: [
    // 1. Over his shoulder: the console, the chair nobody sits in.
    { dur: PICTURE, cam: { pos: [at(238.6, 1.95, -1.9), at(239.5, 1.8, -1.5)], look: [at(243.6, 1.3, 0.3), at(243.6, 1.3, 0.3)], fov: [44, 38], ease: 'inOut', sway: 0.006 } },
    // 2. The photograph, under the lamp.
    { dur: FACE - PICTURE, cam: { pos: [at(242.72, 1.3, 1.34), at(242.9, 1.24, 1.38)], look: [at(243.6, 1.14, 1.44), at(243.6, 1.14, 1.44)], fov: [36, 30], sway: 0.003 } },
    // 3. His face. The recording stops in the middle of this shot and the shot does not.
    { dur: LOAD - FACE, cam: { pos: [at(243.3, 1.72, 1.35), at(243.2, 1.72, 1.1)], look: [at(C - 0.3, 1.68, -0.1), at(C - 0.3, 1.66, -0.1)], fov: [40, 33], ease: 'inOut', sway: 0.004 } },
    // 4. From the door: one lamp, one man, and what he does with his hands.
    { dur: OUTRO_END - LOAD, cam: { pos: [at(233.6, 1.5, 2.6), at(232.2, 1.55, 2.9)], look: [at(242, 1.25, 0.1), at(242, 1.25, 0.1)], fov: [36, 44], ease: 'inOut', sway: 0.005 } },
  ],
  actors: [{ id: 'garrick', variant: 'garrick', at: at(C - 0.3, 0, -0.1), yaw: EAST, pose: 'standing' }],
  cues: [
    { t: 1.2, type: 'pose', id: 'garrick', pose: 'atRail', dur: 1.6 },
    { t: FACE - 0.1, type: 'pose', id: 'garrick', pose: 'aside', dur: 0.01 },
    { t: LOG_CUT + 1.6, type: 'pose', id: 'garrick', pose: 'standing', dur: 1.8 },
    { t: LOAD + 1.8, type: 'pose', id: 'garrick', pose: 'cuff', dur: 1.1 },
    { t: LOAD + 5.2, type: 'pose', id: 'garrick', pose: 'standing', dur: 1.2 },
  ],
  subtitles: [
    { t: 3.2, dur: 4.6, speaker: 'CAPT OWEN GARRICK', voice: 'l8_outro_owen_01', text: "Transit eleven. Anchor holds. I'm standing on grass." },
    { t: 11.2, dur: 4.4, speaker: 'CAPT OWEN GARRICK', voice: 'l8_outro_owen_02', text: "The window's beautiful, Ross. There's a sky." },
    { t: LOG_CUT - 1.9, dur: 1.9, speaker: 'CAPT OWEN GARRICK', voice: 'l8_outro_owen_03', text: "I'll bring you a..." },
  ],
  sfx: [],
  events: [
    { t: 1.8, name: 'hook', id: 'log_play' },
    { t: LOG_CUT, name: 'hook', id: 'log_cut' },
    { t: LOAD + 2.4, name: 'hook', id: 'load_pistol' },
    ...lamps(2, OUTRO_END, [
      [0, null],
      [FACE, { at: at(243.5, 1.35, 0.5), color: '#ffc27a', intensity: 5, distance: 6 }],
      [LOAD, null],
    ]),
  ],
  titles: [{ t: 31.0, dur: 3.2, style: 'sting', title: 'OWEN', place: DATE.now }],
};

export const GARRICK_SCENES = Object.freeze({ l8_intro: L8_INTRO, l8_outro: L8_OUTRO });
