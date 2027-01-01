/**
 * LEVEL 10, the two scenes of OPEN DOOR. Both are played live, so the director never sees them: the mission runs them by
 * these tables (mission/opendoor.js) and nothing waits for a recording.
 *
 * FOUR HUNDRED (l10_intro, 35 s): the player's own eyes, near the crowd. It is over when he walks off.
 * COLLISION (l10_collision, 30 s): the camera lifts from his eyes while the button stays down. Letting go puts him back
 * in them at once and the slip begins. FIRE skips it, the shift button never does.
 */
import { X } from '../world/opendoor/layout.js';

const freeze = Object.freeze;
const at = (x, y, z) => freeze([X(x), y, z]);

export const L10_INTRO = freeze({
  id: 'l10_intro', live: true, title: 'Four Hundred', dur: 35, free: 24,
  subtitles: freeze([
    { t: 4, dur: 7, speaker: 'DR SATO', voice: 'l10_intro_sato_01', text: "It's a path. Walk it. Don't stop, and don't look back for him. He'll be busy." },
    { t: 18, dur: 2.4, speaker: 'SGT HOLT', voice: 'l10_intro_holt_01', text: 'Stay close to me.' },
  ].map(freeze)),
  /** Who stands in front of them: [cast name, x, z, yaw as actors have it, clip]. */
  people: freeze([
    freeze(['sato', X(36.4), 3.4, -Math.PI / 2 - 0.3, 'Idle_Gun']), freeze(['nell', X(37.2), 1.4, Math.PI / 2 + 0.3, 'Idle_Gun']),
    freeze(['asf', X(35.4), 7.2, Math.PI / 2, 'Idle_Gun']),
  ]),
});

/** Camera keys: [seconds, position, what it looks at]. Null is his own eyes. */
export const COLLISION_KEYS = freeze([
  freeze([0, null, null]),
  freeze([4, at(351, 3.4, -2.2), at(382, 3.4, 0)]),
  freeze([9, at(366, 4.4, -1), at(400, 5.4, 1)]),
  freeze([15, at(379, 7.2, -3.4), at(404, 4.6, 5)]),
  freeze([21, at(389, 9, -1.5), at(372, 2.4, 1.5)]),
  freeze([26, at(372, 4.6, -0.6), at(430, 3.4, 1)]),
  freeze([30, null, null]),
]);
export const L10_COLLISION = freeze({
  id: 'l10_collision', live: true, title: 'Collision', dur: 30, skipAfter: 1,
  subtitles: freeze([freeze({ t: 14.4, dur: 2.8, speaker: 'CPL OKAFOR', voice: 'l10_collision_okafor_01', text: 'Is that a tram? In the wall?' })]),
  tram: 10.5,
  /** Jolts as one tier goes through another: [seconds, strength]. */
  jolts: freeze([freeze([2.2, 0.35]), freeze([7.4, 0.4]), freeze([12.6, 0.5]), freeze([19.2, 0.35]), freeze([24.4, 0.3])]),
});
export const LIVE_SCENES = freeze({ l10_intro: L10_INTRO, l10_collision: L10_COLLISION });
/** Scenes for the director: none. */
export const OPENDOOR_SCENES = freeze({});

const smooth = (k) => k * k * (3 - 2 * k);
const mix = (a, b, k) => a + (b - a) * k;
/**
 * The camera `t` seconds in, written to `out` as { pos: [3], look: [3] }. `eye` and `ahead` are his own eyes and a point
 * he looks at, for the first and the last key.
 */
export function collisionCamera(t, eye, ahead, out = { pos: [0, 0, 0], look: [0, 0, 0] }) {
  const keys = COLLISION_KEYS;
  let i = 1;
  while (i < keys.length - 1 && t > keys[i][0]) i += 1;
  const [a, b] = [keys[i - 1], keys[i]];
  const k = smooth(Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))));
  for (let n = 0; n < 3; n++) {
    out.pos[n] = mix((a[1] ?? eye)[n], (b[1] ?? eye)[n], k);
    out.look[n] = mix((a[2] ?? ahead)[n], (b[2] ?? ahead)[n], k);
  }
  return out;
}
