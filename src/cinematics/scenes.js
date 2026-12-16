/**
 * Cutscene data for the in-engine director (director.js).
 *
 * Scene: { id, handoff: 'blend' | 'fade', fadeIn?, fadeOut?, shots[], actors[], cues[], subtitles[], sfx[], events[] }
 * - shots are consecutive: { dur, cam: { pos[], look[], fov[], ease, sway, roll } }. Camera curves take
 *   2 or more points spread evenly over the shot (2 = lerp, 3+ = Catmull-Rom). fov is vertical degrees.
 * - points are world [x, y, z], or rel(x, y, z) which is offset from the player position at scene start.
 * - actors spawn at t (default 0): { id, variant: 'asf' | 'voss' | 'salvage' | 'watch' | 'holt', at, yaw, clip }. Soldier yaw faces
 *   (sin yaw, cos yaw), so +X is PI / 2, -X is -PI / 2, +Z is 0, -Z is PI.
 * - cues (scene time t): spawn, despawn, play { clip }, face { yaw | lookAt }, move { path[], speed, clip, after }.
 * - subtitles: { t, dur, speaker, text, voice? }. voices: { t, voice, volume?, overlap? } plays with no text.
 * - music: audio music state set when the scene starts. stageTime(t): scene time to staging set time.
 * - sfx: { t, name: enemyShot | telegraph | tick | deny | bodyHit | explosion | chargeBeep, at?, size?, urgent? }.
 *   events: { t, name: 'shake', trauma }, { t, name: 'stage', id } (stage: true scenes only), or
 *   { t, name: 'hook', id }, which calls the onEvent(id) given to play().
 * - titles: { t, dur, title, place } large title card.
 * Text is user facing: plain commas and periods only.
 */

import { BASE_Z, POD_X, SPACE_Z } from './introSet.js';

const HALF_PI = Math.PI / 2;
const rel = (x, y, z) => ({ p: [x, y, z], rel: 'player' });

// ---------------------------------------------------------------------------------------------
// 1. INTRO: 2650 from orbit, the Merrow Watch base is raided, Holt wakes from stasis. About 50 s.
// Plays on staging sets far outside the level (introSet.js), then hands back to the wake beat.
// ---------------------------------------------------------------------------------------------
const space = (x, y, z) => [x, y, SPACE_Z + z];
const hall = (x, y, z) => [x, y, BASE_Z + z];
const bay = (x, y, z) => [POD_X + x, y, BASE_Z + z];

const INTRO = {
  id: 'intro',
  stage: true,
  handoff: 'fade',
  music: 'cutscene',
  // introSet.js animates on a 43 s timeline, so map each shot of this scene back onto it.
  stageTime(t) {
    const now = [0, 6, 12, 23, 29, 34, 42, 46, 50];
    const set = [0, 6, 12, 19, 24, 29, 35, 39, 43];
    let i = 0;
    while (i < now.length - 2 && t >= now[i + 1]) i += 1;
    return set[i] + ((t - now[i]) / (now[i + 1] - now[i])) * (set[i + 1] - set[i]);
  },
  fadeIn: 1.2,
  fadeOut: 0.7,
  shots: [
    // 0 to 6: the planet from orbit, slow push in.
    { dur: 6.0, cam: { pos: [space(-16, 7, 66), space(-9, 4, 48)], look: [space(-9, 0, 0), space(-7, 0, 0)], fov: [46, 42], sway: 0 } },
    // 6 to 12: the blast wall goes.
    { dur: 6.0, cam: { pos: [hall(1.2, 2.3, 7), hall(0.8, 2.0, 4)], look: [hall(0, 1.8, -12)], fov: [50, 46] } },
    // 12 to 23: Voss leads the Sealing Force through the fire.
    { dur: 11.0, cam: { pos: [hall(1.5, 0.9, -1.2), hall(1.1, 1.15, -2.2)], look: [hall(0, 1.5, -10), hall(0, 1.5, -7)], fov: [46, 40] } },
    // 23 to 29: the base is overrun.
    { dur: 6.0, cam: { pos: [hall(-5.2, 3.4, 5.5), hall(-4.2, 2.8, 3.6)], look: [hall(0.5, 1, -3)], fov: [54, 50], roll: 0.05, sway: 0.03 } },
    // 29 to 34: the Watch runs in to the pod.
    { dur: 5.0, cam: { pos: [bay(-3.0, 1.9, 3.4), bay(-2.4, 1.7, 2.6)], look: [bay(1.6, 1.2, 0), bay(0, 1.4, -1.5)], fov: [54, 48], sway: 0.02 } },
    // 34 to 42: Holt asleep in the tank.
    { dur: 8.0, cam: { pos: [bay(0.9, 1.5, 2.0), bay(0.25, 1.85, 0.55)], look: [bay(0, 1.4, -1.5), bay(0, 1.82, -1.5)], fov: [46, 40] } },
    // 42 to 46: the tank drains and opens.
    { dur: 4.0, cam: { pos: [bay(-1.1, 1.7, 0.9), bay(-0.7, 1.8, 0.55)], look: [bay(0, 1.55, -1.5)], fov: [46, 44] } },
    // 46 to 50: first person, pulling the lines away.
    { dur: 4.0, cam: { pos: [bay(0, 1.92, -1.3), bay(0, 1.88, -1.05)], look: [bay(0, 1.0, 0.4), bay(0, 1.55, 1.5)], fov: [62, 58], sway: 0.008 } },
  ],
  titles: [{ t: 0.8, dur: 4.8, title: '2650', place: 'MERROW ARC' }],
  actors: [],
  cues: [
    // Voss and troopers come through the breach.
    { t: 10.5, type: 'spawn', id: 'voss', variant: 'voss', at: hall(0, 0, -13), yaw: 0 },
    { t: 10.5, type: 'spawn', id: 'a1', variant: 'asf', at: hall(-1.3, 0, -14), yaw: 0 },
    { t: 10.5, type: 'spawn', id: 'a2', variant: 'asf', at: hall(1.3, 0, -14), yaw: 0 },
    { t: 10.5, type: 'spawn', id: 'a3', variant: 'asf', at: hall(-0.6, 0, -15.5), yaw: 0 },
    { t: 11.0, type: 'move', id: 'voss', path: [hall(0, 0, -5.6)], speed: 1.25, clip: 'Walk', after: 'Idle_Gun' },
    { t: 11.6, type: 'move', id: 'a1', path: [hall(-1.6, 0, -11), hall(-2.3, 0, -6)], speed: 1.6, clip: 'Walk', after: 'Idle_Gun_Pointing' },
    { t: 11.8, type: 'move', id: 'a2', path: [hall(1.6, 0, -11), hall(2.2, 0, -6.6)], speed: 1.6, clip: 'Walk', after: 'Idle_Gun_Pointing' },
    { t: 13.0, type: 'move', id: 'a3', path: [hall(-0.7, 0, -8.4)], speed: 1.5, clip: 'Walk', after: 'Idle_Gun_Pointing' },
    // Overrun: two defenders fall back under fire.
    { t: 23.0, type: 'spawn', id: 'd1', variant: 'watch', at: hall(2.4, 0, 0.8), yaw: Math.PI, clip: 'Idle_Gun_Shoot' },
    { t: 23.0, type: 'spawn', id: 'd2', variant: 'watch', at: hall(-1.2, 0, -0.6), yaw: Math.PI, clip: 'Idle_Gun_Pointing' },
    { t: 23.0, type: 'despawn', id: 'voss' },
    { t: 23.1, type: 'move', id: 'a1', path: [hall(-2.0, 0, -2.6)], speed: 2.6, clip: 'Run_Shoot', after: 'Idle_Gun_Pointing' },
    { t: 23.1, type: 'move', id: 'a2', path: [hall(1.8, 0, -3.4)], speed: 2.6, clip: 'Run_Shoot', after: 'Idle_Gun_Pointing' },
    { t: 23.1, type: 'move', id: 'a3', path: [hall(0.2, 0, -4.2)], speed: 2.4, clip: 'Run_Shoot', after: 'Idle_Gun_Pointing' },
    { t: 24.6, type: 'play', id: 'd2', clip: 'Death', fade: 0.1 },
    { t: 26.4, type: 'play', id: 'd1', clip: 'HitRecieve' },
    // Pod bay: Holt floats, two of the Watch run in.
    { t: 29.0, type: 'despawn', id: 'a1' },
    { t: 29.0, type: 'despawn', id: 'a2' },
    { t: 29.0, type: 'despawn', id: 'a3' },
    { t: 29.0, type: 'despawn', id: 'd1' },
    { t: 29.0, type: 'despawn', id: 'd2' },
    { t: 29.0, type: 'spawn', id: 'holt', variant: 'holt', at: bay(0, 0.42, -1.5), yaw: 0, clip: 'Idle_Neutral' },
    { t: 29.0, type: 'play', id: 'holt', clip: 'Idle_Neutral', fade: 0, timeScale: 0.2 },
    { t: 29.0, type: 'spawn', id: 'w1', variant: 'watch', at: bay(4.2, 0, 1.8), yaw: -HALF_PI },
    { t: 29.0, type: 'spawn', id: 'w2', variant: 'watch', at: bay(4.4, 0, 2.6), yaw: -HALF_PI },
    { t: 29.2, type: 'move', id: 'w1', path: [bay(1.25, 0, -0.5)], speed: 2.8, clip: 'Run', after: 'Idle_Gun' },
    { t: 29.6, type: 'move', id: 'w2', path: [bay(2.0, 0, 1.0), bay(-1.3, 0, -0.3)], speed: 3.0, clip: 'Run', after: 'Idle_Gun' },
    { t: 32.6, type: 'face', id: 'w1', lookAt: bay(0, 0, -1.5) },
    { t: 33.0, type: 'face', id: 'w2', lookAt: bay(0, 0, -1.5) },
    // Holt wakes: drops to the floor of the tank as it drains, then we see through his eyes.
    { t: 43.4, type: 'play', id: 'holt', clip: 'HitRecieve', timeScale: 0.5 },
    { t: 46.0, type: 'despawn', id: 'holt' },
    { t: 46.0, type: 'despawn', id: 'w1' },
    { t: 46.0, type: 'despawn', id: 'w2' },
    { t: 46.0, type: 'spawn', id: 'w1', variant: 'watch', at: bay(0.95, 0, 0.7), yaw: Math.PI + 0.6, clip: 'Idle_Gun' },
    { t: 46.0, type: 'spawn', id: 'w2', variant: 'watch', at: bay(-1.1, 0, 1.3), yaw: Math.PI - 0.6, clip: 'Idle_Gun_Pointing' },
  ],
  subtitles: [
    { t: 1.0, dur: 4.64, speaker: 'CONTROL', voice: 'intro_wren_01', text: 'Merrow Arc. Sealed for two hundred thirty nine years.' },
    { t: 6.9, dur: 3.3, speaker: 'MERROW WATCH', voice: 'intro_watch_01', text: 'Breach! They blew the wall! Weapons up!' },
    { t: 12.2, dur: 5.03, speaker: 'ASF CMDR VOSS', voice: 'intro_voss_01', text: 'Commander Voss, Sealing Force. Nobody leaves Line 17.' },
    { t: 17.2, dur: 4.84, speaker: 'ASF CMDR VOSS', voice: 'intro_voss_02', text: 'The Escapement is here. Bring me Holt.' },
    { t: 23.3, dur: 3.78, speaker: 'MERROW WATCH', voice: 'intro_watch_02', text: "Two down! We can't hold them!" },
    { t: 26.9, dur: 4.5, speaker: 'CONTROL', voice: 'intro_wren_02', text: 'The base is lost. Get to the pod. Wake Holt. Now.' },
    { t: 31.2, dur: 3.04, speaker: 'MERROW WATCH', voice: 'intro_watch_03', text: "Pod's live. Starting the wake cycle." },
    { t: 34.2, dur: 4.16, speaker: 'CONTROL', voice: 'intro_wren_03', text: 'Holt. Sergeant Vaughn Holt. Wake up.' },
    { t: 38.2, dur: 3.68, speaker: 'CONTROL', voice: 'intro_wren_04', text: 'Voss wants your Escapement. It opens the Seal.' },
    { t: 42.0, dur: 3.47, speaker: 'MERROW WATCH', voice: 'intro_watch_04', text: 'Draining. Easy, Sergeant. Pull those lines.' },
    { t: 46.2, dur: 3.44, speaker: 'CONTROL', voice: 'intro_wren_05', text: "I'm Wren. You wanted out. Move." },
  ],
  // Voice only: the wake gasp layers over the Watch line.
  voices: [{ t: 43.6, voice: 'intro_holt_01', volume: 0.55, overlap: true }],
  sfx: [
    { t: 6.6, name: 'telegraph' },
    { t: 7.0, name: 'enemyShot' },
    { t: 7.05, name: 'bodyHit' },
    { t: 7.2, name: 'enemyShot' },
    { t: 23.4, name: 'enemyShot' },
    { t: 23.9, name: 'enemyShot' },
    { t: 24.6, name: 'bodyHit' },
    { t: 25.2, name: 'enemyShot' },
    { t: 26.4, name: 'bodyHit' },
    { t: 42.9, name: 'tick' },
    { t: 44.4, name: 'deny' },
  ],
  events: [
    { t: 6.0, name: 'stage', id: 'base' },
    { t: 7.0, name: 'shake', trauma: 1.0 },
    { t: 23.2, name: 'shake', trauma: 0.6 },
    { t: 26.3, name: 'shake', trauma: 0.55 },
    { t: 29.0, name: 'stage', id: 'pod' },
    { t: 32.0, name: 'shake', trauma: 0.35 },
  ],
};

// ---------------------------------------------------------------------------------------------
// 2. MID: the two ASF at the bulkhead end spot the player. About 8 s.
// The stand-ins stay on the real troopers' spawn marks, so the real group resumes with no pop.
// ---------------------------------------------------------------------------------------------
const SPOTTED = {
  id: 'spotted',
  handoff: 'blend',
  shots: [
    // 1. Over the shoulder, pushing toward the far pair.
    {
      dur: 3.4,
      cam: {
        pos: [rel(-0.7, 1.7, 0.5), rel(2.6, 1.7, 0.2)],
        look: [[-33.0, 1.4, 0.5]],
        fov: [50, 40],
      },
    },
    // 2. Low between the east barriers: hold on the North trooper as they fire, then a slow pan across the exit to
    // the South one. The two stand 10 m apart, so a single wide frame leaves both small and behind cover.
    {
      dur: 4.8,
      cam: {
        pos: [[-39.5, 1.3, 2.0], [-39.5, 1.3, -2.0]],
        look: [[-33.0, 1.25, -5.0], [-32.9, 1.25, -4.6], [-30.0, 1.4, 0.2], [-33.5, 1.2, 5.8]],
        fov: [30, 28],
        ease: 'linear',
        sway: 0.006,
      },
    },
  ],
  actors: [
    { id: 'm1', variant: 'asf', at: [-33.0, 0, -5.0], yaw: 0, clip: 'Idle_Gun' },
    { id: 'm2', variant: 'asf', at: [-33.5, 0, 6.0], yaw: 0, clip: 'Idle_Gun' },
  ],
  cues: [
    { t: 1.0, type: 'face', id: 'm1', yaw: -HALF_PI },
    { t: 1.2, type: 'face', id: 'm2', yaw: -HALF_PI },
    { t: 1.1, type: 'play', id: 'm1', clip: 'Idle_Gun_Pointing' },
    { t: 1.3, type: 'play', id: 'm2', clip: 'Idle_Gun_Pointing' },
    { t: 5.3, type: 'play', id: 'm1', clip: 'Idle_Gun_Shoot' },
    { t: 6.0, type: 'play', id: 'm1', clip: 'Idle_Gun_Pointing' },
  ],
  subtitles: [
    { t: 0.3, dur: 2.89, speaker: 'ASF PIKE', voice: 'spot_pike_01', text: 'Okafor. Movement, down the line.' },
    { t: 2.9, dur: 2.56, speaker: 'ASF OKAFOR', voice: 'spot_oka_01', text: "Wrist band. That's Holt." },
    { t: 5.3, dur: 3.13, speaker: 'ASF OKAFOR', voice: 'spot_oka_02', text: 'Voss wants the arm. Open fire!' },
  ],
  sfx: [{ t: 1.2, name: 'telegraph', at: [-33.0, 1.4, -5.0] }],
};

// ---------------------------------------------------------------------------------------------
// 3. SENDOFF: Holt shoves the ASF charge out of the breach onto their cutter. About 11 s.
// Starts the moment the cart tips over the lip; the fall, the blast and the sinking are the real
// finale pieces (stackFinale.js) animating in the world, the camera only frames them.
// Breach x 114.3, y 10.5 to 14.5, z -20 to -16. Cutter deck y 2.2, bridge house x 117.2 to 122.6.
// ---------------------------------------------------------------------------------------------
const SENDOFF = {
  id: 'sendoff',
  handoff: 'fade',
  fadeOut: 0.8,
  shots: [
    // 1. On the cutter's bow, looking up the stack as the cart comes out of the hole and drops.
    {
      dur: 2.5,
      cam: {
        pos: [[117.0, 3.9, -31.0], [117.2, 3.7, -30.2]],
        look: [[115.2, 11.6, -18.2], [115.8, 6.2, -18.1], [116.4, 3.0, -18.0]],
        fov: [52, 46],
        ease: 'linear',
        sway: 0.01,
      },
    },
    // 2. Far out on the basin: the cutter goes up at the foot of the stack, under the Arc's sea wall.
    {
      dur: 4.5,
      cam: {
        pos: [[148.0, 8.0, -46.0], [152.0, 11.5, -50.0]],
        look: [[118.0, 6.0, -18.0], [117.0, 7.0, -17.0]],
        fov: [46, 50],
        sway: 0.012,
      },
    },
    // 3. From the breach, Holt's eye line: the wreck burning and rolling under.
    {
      dur: 4.6,
      cam: {
        pos: [[113.3, 12.2, -18.1], [113.7, 12.4, -17.7]],
        look: [[119.0, 1.4, -18.4], [120.0, -1.2, -17.6]],
        fov: [54, 50],
        sway: 0.008,
      },
    },
  ],
  actors: [],
  cues: [],
  subtitles: [
    { t: 0.2, dur: 2.2, speaker: 'ASF CUTTER', text: 'Charge over the side. It is coming down on the deck.' },
    { t: 3.2, dur: 3.4, speaker: 'ASF CMDR VOSS', text: 'All hands, off the cutter. Leave it.' },
    { t: 7.2, dur: 3.8, speaker: 'CONTROL', text: 'You gave it back to them. Remind me never to leave anything on your deck, Holt.' },
  ],
  events: [
    { t: 2.3, name: 'shake', trauma: 0.9 },
    { t: 3.6, name: 'shake', trauma: 0.4 },
  ],
};

// ---------------------------------------------------------------------------------------------
// 4. OUTRO: Wren's crew door is open at the foot of the Lamp Stack. About 15 s.
// World space inside the NOW Lamp Stack (x 94.6 to 114, z -22 to -2), the crew door on its south wall.
// Plays straight after the sendoff, so it fades in from its dip to black.
// ---------------------------------------------------------------------------------------------
const OUTRO = {
  id: 'outro',
  handoff: 'blend',
  music: 'explore',
  fadeIn: 0.8,
  shots: [
    // 1. Walking up to the open crew door, the crew passage lit orange beyond it.
    {
      dur: 5.0,
      cam: {
        pos: [[109.6, 1.7, -9.0], [110.5, 1.65, -5.6]],
        look: [[110.8, 1.5, -1.0], [110.8, 1.4, 1.5]],
        fov: [50, 46],
      },
    },
    // 2. Slow arc past the encased lighthouse, the old red band showing through the concrete.
    {
      dur: 4.8,
      cam: {
        pos: [[98.4, 1.6, -5.6], [97.0, 2.6, -9.0], [97.4, 3.6, -13.0]],
        look: [[100.6, 5.2, -11.4]],
        fov: [50, 46],
      },
    },
    // 3. Pull back and up across the stack to the breach, fire light from the wreck outside.
    {
      dur: 5.4,
      cam: {
        pos: [[106.0, 1.8, -6.0], [101.0, 6.5, -12.5]],
        look: [[112.0, 9.0, -14.0], [114.3, 12.4, -18.0]],
        fov: [54, 60],
      },
    },
  ],
  actors: [],
  cues: [],
  subtitles: [
    { t: 0.4, dur: 4.55, speaker: 'CONTROL', voice: 'outro_wren_01', text: "Holt, you're through. Scrubber halls, behind that wall." },
    { t: 5.0, dur: 4.48, speaker: 'CONTROL', voice: 'outro_wren_03', text: 'Your Escapement ticked twice. Someone shifted with you.' },
    { t: 10.4, dur: 3.95, speaker: 'ASF CMDR VOSS', voice: 'outro_voss_01', text: 'Run, Holt. The second hand always catches up.' },
  ],
  sfx: [
    { t: 6.2, name: 'tick' },
    { t: 6.9, name: 'tick' },
  ],
};

export const CUTSCENES = Object.freeze({ intro: INTRO, spotted: SPOTTED, sendoff: SENDOFF, outro: OUTRO });
/** Voice line ids a scene plays, for preloading. */
export const sceneVoiceIds = ({ subtitles = [], voices = [] }) =>
  [...subtitles, ...voices].map((line) => line.voice).filter(Boolean);
export const CUTSCENE_IDS = Object.freeze(Object.keys(CUTSCENES));
