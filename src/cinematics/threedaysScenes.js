/**
 * LEVEL 11, the scenes of THREE DAYS. Scene data for director.js, registered by the pack.
 *
 * THE PARK (l11_intro, 20 s). Dark, birds, a dog. Then the eyes open on wet grass, and it is his own eyes that stand up.
 * THE CITY (l11_bridge, 40 s). The last time the camera leaves him: two small people on a long bridge. Almost silent.
 *
 * REAL OR TRAP (L11_ARGUE) has no camera. mission/threedays.js plays it in place, by distance, while he walks about.
 * Hooks for the mission: eyes_open, bark, far_end.
 */
import { SPAWNS, X } from '../world/threedays/layout.js';

const at = (x, y, z) => [X(x), y, z];
const EAST = Math.PI / 2; // actors face (sin yaw, cos yaw)
const P = SPAWNS.park;
const EYE = 1.62;
const ahead = (d, y) => [P.x + d, y, P.z];

export const L11_INTRO = {
  id: 'l11_intro',
  handoff: 'blend',
  fadeIn: 7,
  shots: [
    // 1. On his side in the grass. The path, legs, a bucket going by.
    { dur: 8.5, cam: { pos: [[P.x - 0.4, 0.2, P.z + 2.6], [P.x - 0.4, 0.26, P.z + 2.5]], look: [at(26, 0.5, 5.2), at(27, 0.9, 5)], fov: [38, 42], roll: [0.5, 0.42], sway: 0.006 } },
    // 2. Up on an elbow: the trees, the light coming through them.
    { dur: 5.5, cam: { pos: [[P.x - 0.4, 0.26, P.z + 2.5], [P.x - 0.35, 0.62, P.z + 1.9]], look: [at(27, 0.9, 5), at(36, 4.6, 11)], fov: [42, 50], roll: [0.42, 0.1], sway: 0.008, ease: 'inOut' } },
    // 3. And on his feet.
    { dur: 6, cam: { pos: [[P.x - 0.35, 0.62, P.z + 1.9], [P.x - 0.2, 1.15, P.z + 0.8], [P.x, EYE, P.z]], look: [at(36, 4.6, 11), at(40, 2.6, 6), ahead(28, 0.1 + EYE * 0.93)], fov: [50, 56], roll: [0.1, 0], sway: 0.01, ease: 'inOut' } },
  ],
  actors: [],
  cues: [],
  subtitles: [],
  sfx: [],
  events: [
    { t: 3.2, name: 'hook', id: 'bark' },
    { t: 6, name: 'hook', id: 'eyes_open' },
  ],
};

const WALK = 1.25;
const FROM = 262;
export const L11_BRIDGE = {
  id: 'l11_bridge',
  handoff: 'blend',
  shots: [
    // 1. Off his shoulder and up. Ines is beside him.
    { dur: 9, cam: { pos: [at(258.6, 1.8, 0.4), at(259, 3.6, -1.6), at(258, 7.5, -4.2)], look: [at(268, 1.5, 0.6), at(274, 1.4, 0.6), at(284, 2, 0.6)], fov: [52, 46], ease: 'inOut', sway: 0.012 } },
    // 2. From out on the water: the bridge, and two people on it.
    { dur: 13, cam: { pos: [at(292, 1.2, 60), at(304, 3.2, 56)], look: [at(281, 3.4, 4), at(289, 3.8, 4)], fov: [34, 30], ease: 'inOut', sway: 0.02 } },
    // 3. Behind them, high: the barrier, and what stands over the sea behind it.
    { dur: 11, cam: { pos: [at(270, 17, -12), at(280, 20, -10)], look: [at(330, 4, 0), at(352, 6, 0)], fov: [46, 40], ease: 'inOut', sway: 0.014 } },
    // 4. Down again at the far end, to where he stands.
    { dur: 7, cam: { pos: [at(327, 6, -2), at(334.6, 2.6, 0.6), [SPAWNS.far.x, EYE, SPAWNS.far.z]], look: [at(352, 3, 0), at(360, 2.2, 1), at(372, 1.9, 1.2)], fov: [44, 56], ease: 'inOut', sway: 0.01 } },
  ],
  actors: [
    { t: 0, id: 'holt', variant: 'holt', at: at(FROM, 0, 1.2), yaw: EAST, clip: 'Walk' },
    { t: 0, id: 'ines', variant: 'ines', at: at(FROM + 0.5, 0, 0.1), yaw: EAST, clip: 'Walk' },
  ],
  cues: [
    { t: 0, type: 'move', id: 'holt', path: [at(FROM + 50, 0, 1.2)], speed: WALK, clip: 'Walk', after: 'Idle_Gun', fade: 0 },
    { t: 0, type: 'move', id: 'ines', path: [at(FROM + 50.5, 0, 0.1)], speed: WALK, clip: 'Walk', after: 'Idle_Gun', fade: 0 },
    { t: 33, type: 'despawn', id: 'holt' },
    { t: 33, type: 'despawn', id: 'ines' },
  ],
  subtitles: [{ t: 26, dur: 3.6, speaker: 'INES MOREAU', voice: 'l11_bridge_ines_01', text: "So you're the one I keep talking to." }],
  sfx: [],
  events: [{ t: 33, name: 'hook', id: 'far_end' }],
};

/** REAL OR TRAP. Each of them makes sense without the other: he may only hear one half. */
export const L11_ARGUE = Object.freeze({
  id: 'l11_argue',
  length: 50,
  subtitles: Object.freeze([
    { t: 1.5, dur: 4.6, speaker: 'SPC BRANDT', voice: 'l11_argue_brandt_01', text: 'They let us through. Garrick let us through. Why?' },
    { t: 8, dur: 4.4, speaker: 'CPL OKAFOR', voice: 'l11_argue_okafor_01', text: "It's real. Smell it. Nobody fakes rain." },
    { t: 14.5, dur: 6, speaker: 'SPC BRANDT', voice: 'l11_argue_brandt_02', text: 'Perhaps this is the waiting room for Order 7. Perhaps we are the test.' },
    { t: 23, dur: 4.8, speaker: 'CPL OKAFOR', voice: 'l11_argue_okafor_02', text: "Lena. There's a dog. Somebody here owns a dog." },
    { t: 29.5, dur: 3, speaker: 'SPC BRANDT', voice: 'l11_argue_brandt_03', text: 'That is not evidence.' },
    { t: 35.5, dur: 3.8, speaker: 'CPL OKAFOR', voice: 'l11_argue_okafor_03', text: 'Ask him, then. He held the door.' },
    { t: 42, dur: 4.4, speaker: 'SPC BRANDT', voice: 'l11_argue_brandt_04', text: 'He does not know either. Look at him.' },
  ].map(Object.freeze)),
});

export const THREEDAYS_SCENES = { l11_intro: L11_INTRO, l11_bridge: L11_BRIDGE };
