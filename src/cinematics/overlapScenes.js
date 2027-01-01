/**
 * LEVEL 9, the three scenes of OVERLAP.
 *
 * 10a WRONG WRIST (l9_intro, 40 s) and 10b BOTH AT ONCE (l9_both, 15 s) are played live: the player keeps his own eyes,
 * the mission says the lines by this table (mission/overlap.js) and nothing waits for a recording. They are not shots,
 * so the director never sees them.
 *
 * 10c BRING ME THE DEVICE (l9_outro, 45 s) is a cutscene for director.js: three security cameras and the command post.
 * The pictures are cold and grainy (fx/overlapFx.js), and in them Holt walks in front of forty families with the other
 * city showing through. Hooks for the mission: cctv_1 to cctv_3, post, ghost_on, ghost_off, house_on, house_off, dead.
 */
import meta from '../packs/opendoor.meta.js';
import { X } from '../world/overlap/layout.js';

const freeze = Object.freeze;
const at = (x, y, z) => [X(x), y, z];

// ---------------------------------------------------------------------------------------------
// Live
// ---------------------------------------------------------------------------------------------
/** `hold` is when the prompt comes up: on Sato's word, not before. `free` is when his feet are his own again. */
export const L9_INTRO = freeze({
  id: 'l9_intro', live: true, dur: 40, free: 20.4, hold: 20.4,
  subtitles: freeze([
    { t: 3.2, dur: 6.2, speaker: 'DR SATO', voice: 'l9_intro_sato_01', text: "It doesn't care who you are. It latched onto the first hand that steadied it." },
    { t: 11.4, dur: 2.4, speaker: 'SGT HOLT', voice: 'l9_intro_holt_01', text: 'Then it picked wrong.' },
    { t: 16.6, dur: 3.8, speaker: 'DR SATO', voice: 'l9_intro_sato_02', text: "Probably. Hold it. Don't press. Hold." },
    { t: 26.5, dur: 4.8, speaker: 'CPL OKAFOR', voice: 'l9_intro_okafor_01', text: "Don't look at me, Sarge. It won't come off for me either." },
  ].map(freeze)),
  /** His right hand at the cuff: it pulls, twists, and lets go. */
  pulls: freeze([1.2, 2.6, 8.9, 14.2]),
});
/** `side`: metres to the left (negative) or right of where he looks, for the voice. Two cities, taking turns. */
export const L9_BOTH = freeze({
  id: 'l9_both', live: true, dur: 15,
  subtitles: freeze([
    { t: 0.5, dur: 2.5, speaker: 'INES MOREAU', voice: 'l9_both_ines_01', side: -3, era: 0, text: 'This alley always floods.' },
    { t: 3.6, dur: 2.4, speaker: 'CPL OKAFOR', voice: 'l9_both_okafor_01', side: 3, era: 1, text: "Alley's clear, Sarge." },
    { t: 7.2, dur: 2.5, speaker: 'INES MOREAU', voice: 'l9_both_ines_02', side: -3, era: 0, text: 'Keep to the left wall.' },
    { t: 10.2, dur: 2.5, speaker: 'CPL OKAFOR', voice: 'l9_both_okafor_02', side: 3, era: 1, text: 'Keep to the left wall.' },
  ].map(freeze)),
});
export const LIVE_SCENES = freeze({ l9_intro: L9_INTRO, l9_both: L9_BOTH });

// ---------------------------------------------------------------------------------------------
// 10c. BRING ME THE DEVICE
// ---------------------------------------------------------------------------------------------
/** The command post: a room of its own behind the walls of the underways (fx and lights as everywhere). */
export const POST = freeze({ x: 150, z: 32 });
const post = (x, y, z) => at(POST.x + x, y, POST.z + z);
const EAST = Math.PI / 2; // actors face (sin yaw, cos yaw)
const NORTH = Math.PI; // towards the screens

const CAM_B = 9.6;
const ROOM = 19.0;
const HART = 26.0;
const GARRICK = 30.8;
const SILENCE = 36.0;
const CAM_C = 39.4;
const END = 45;

const lamps = (slot, end, steps) =>
  steps.flatMap(([t, lamp], i) => (lamp ? [{ t, name: 'lamp', slot, dur: (steps[i + 1]?.[0] ?? end) - t, ...lamp }] : []));

/** Where the column of the recordings walks, and where he walks in front of it. */
export const TAPE_PATH = freeze([[217.6, 0], [220, 0], [223.5, -3.3], [234.5, -3.3], [237.8, 3.3], [248.2, 3.3], [251.5, -3.3], [262, -3.3], [266, 0]].map(([x, z]) => freeze([X(x), 0, z])));

export const L9_OUTRO = {
  id: 'l9_outro',
  handoff: 'cut',
  music: 'cutscene',
  fadeIn: 0.8,
  shots: [
    // 1. Camera 7. Nothing, then a man walking, then everybody behind him.
    {
      dur: CAM_B,
      cam: { pos: [at(238.6, 4.75, -5.7)], look: [at(226, 0.9, -2.6), at(227.5, 0.9, -2.7)], fov: [58], ease: 'inOut', sway: 0 },
    },
    // 2. Camera 9. They go round something that was not there a minute ago.
    {
      dur: ROOM - CAM_B,
      cam: { pos: [at(253.4, 4.75, 5.6)], look: [at(242, 0.9, 2.0), at(244, 0.9, 2.2)], fov: [56], ease: 'inOut', sway: 0 },
    },
    // 3. The command post. She has watched it more than once.
    {
      dur: HART - ROOM,
      cam: { pos: [post(2.7, 1.5, 3.3), post(2.2, 1.55, 2.5)], look: [post(-0.6, 1.5, -2), post(-0.5, 1.5, -2)], fov: [44, 40], sway: 0.006 },
    },
    // 4. Her face, lit by it.
    {
      dur: GARRICK - HART,
      cam: { pos: [post(-1.5, 1.58, -2.1), post(-1.35, 1.6, -1.85)], look: [post(-0.3, 1.58, 0.1), post(-0.3, 1.6, 0.1)], fov: [36, 32], sway: 0.005 },
    },
    // 5. He asks.
    {
      dur: SILENCE - GARRICK,
      cam: { pos: [post(0.2, 1.6, -1.5), post(0.35, 1.62, -1.3)], look: [post(1.6, 1.66, 0.9), post(1.6, 1.68, 0.9)], fov: [38, 33], roll: [0.01, 0], sway: 0.005 },
    },
    // 6. She does not turn round.
    {
      dur: CAM_C - SILENCE,
      cam: { pos: [post(2.3, 1.62, 1.7), post(2.2, 1.62, 1.55)], look: [post(-0.3, 1.5, -0.4), post(-0.3, 1.5, -0.4)], fov: [40, 37], sway: 0.004 },
    },
    // 7. Camera 11. He looks up at it.
    {
      dur: END - CAM_C,
      cam: { pos: [at(266.4, 4.6, -5.2)], look: [at(258, 1.1, -3)], fov: [46], sway: 0 },
    },
  ],
  actors: [{ id: 'holt', variant: 'holt', at: at(219.5, 0, 0), yaw: EAST, clip: 'Walk' }],
  cues: [
    { t: 0.6, type: 'move', id: 'holt', path: [at(224, 0, -3.3), at(234.5, 0, -3.3)], speed: 1.35, clip: 'Walk', after: 'Walk' },
    { t: CAM_B, type: 'spawn', id: 'holt', variant: 'holt', at: at(235.6, 0, -1.2), yaw: EAST, clip: 'Walk' },
    { t: CAM_B, type: 'move', id: 'holt', path: [at(238, 0, 3.3), at(248, 0, 3.3)], speed: 1.35, clip: 'Walk', after: 'Walk' },
    { t: ROOM, type: 'despawn', id: 'holt' },
    { t: ROOM, type: 'spawn', id: 'hart', variant: 'hart', at: post(-0.3, 0, 0.1), yaw: NORTH, pose: 'standing' },
    { t: ROOM, type: 'spawn', id: 'garrick', variant: 'garrick', at: post(1.6, 0, 0.9), yaw: NORTH + 0.35, pose: 'standing' },
    { t: GARRICK + 0.6, type: 'pose', id: 'garrick', pose: 'aside', dur: 1.1 },
    { t: CAM_C, type: 'despawn', id: 'hart' },
    { t: CAM_C, type: 'despawn', id: 'garrick' },
    { t: CAM_C, type: 'spawn', id: 'holt', variant: 'holt', at: at(254.6, 0, -3.3), yaw: EAST, clip: 'Walk' },
    { t: CAM_C, type: 'move', id: 'holt', path: [at(258, 0, -3.2)], speed: 1.35, clip: 'Walk', after: 'Idle_Gun' },
    { t: CAM_C + 2.8, type: 'pose', id: 'holt', pose: 'gazeUp', dur: 0.9 },
  ],
  subtitles: [
    { t: 21.0, dur: 4.8, speaker: 'ADMINISTRATOR HART', voice: 'l9_outro_hart_01', text: 'Lock it all down. Every tier, every door. Bring me the device.' },
    { t: 31.8, dur: 2.6, speaker: 'COL GARRICK', voice: 'l9_outro_garrick_01', text: 'And the people with him?' },
  ],
  sfx: [],
  events: [
    { t: 0, name: 'hook', id: 'cctv_1' },
    { t: 0.2, name: 'hook', id: 'ghost_on' },
    { t: CAM_B, name: 'hook', id: 'cctv_2' },
    { t: CAM_B + 1.6, name: 'hook', id: 'house_on' },
    { t: ROOM, name: 'hook', id: 'post' },
    { t: CAM_C, name: 'hook', id: 'cctv_3' },
    { t: 43.9, name: 'hook', id: 'dead' },
    { t: 40.5, name: 'music', state: 'off', fade: 4 },
    ...lamps(2, CAM_C, [
      [0, null],
      [ROOM, { at: post(-0.3, 2.0, -2.0), color: '#9fd0ff', intensity: 26, distance: 8 }],
    ]),
    ...lamps(1, CAM_C, [
      [0, null],
      [ROOM, { at: post(2.6, 2.7, 2.2), color: '#ffb46a', intensity: 12, distance: 8 }],
    ]),
  ],
  titles: [{ t: 42.0, dur: 2.7, style: 'sting', title: meta.title.toUpperCase(), place: meta.nextTitle }],
};
export const OVERLAP_SCENES = { l9_outro: L9_OUTRO };
