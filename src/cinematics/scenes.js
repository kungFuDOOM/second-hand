/**
 * Cutscene data for the in-engine director (director.js).
 *
 * Scene: { id, handoff: 'blend' | 'fade', fadeIn?, fadeOut?, shots[], actors[], cues[], subtitles[], sfx[], events[] }
 * - shots are consecutive: { dur, cam: { pos[], look[], fov[], ease, sway, roll (radians, or a list) } }. Camera curves take
 *   2 or more points spread evenly over the shot (2 = lerp, 3+ = Catmull-Rom). fov is vertical degrees.
 * - points are world [x, y, z], or rel(x, y, z) which is offset from the player position at scene start.
 * - actors spawn at t (default 0): { id, variant: 'asf' | 'voss' | 'garrick' | 'okafor' | 'marsh' | 'recovery' |
 *   'salvage' | 'watch' | 'holt', at, yaw, clip, pose? }. Soldier yaw faces
 *   (sin yaw, cos yaw), so +X is PI / 2, -X is -PI / 2, +Z is 0, -Z is PI.
 * - cues (scene time t): spawn, despawn, play { clip }, face { yaw | lookAt }, move { path[], speed, clip, after }, dive { dur, height },
 *   pose { pose, dur } (a held pose from actorPoses.js, until the next play, move or despawn).
 * - subtitles: { t, dur, speaker, text, voice? }. voices: { t, voice, volume?, overlap? } plays with no text.
 * - music: audio music state set when the scene starts. stageTime(t): scene time to staging set time.
 * - sfx: { t, name: enemyShot | telegraph | tick | deny | bodyHit | explosion | chargeBeep |
 *   cutterBlast | temporalBreach | bulkheadSlam | scrubberPurge | gridDown | copyDone, at?, size?, urgent?, offset?,
 *   fallback? (a cue to play while that sample has no file) }.
 *   events: { t, name: 'shake', trauma }, { t, name: 'stage', id } (stage: true scenes only), or
 *   { t, name: 'hook', id }, which calls the onEvent(id) given to play().
 *   { t, name: 'music', state, fade } changes the music state in the middle of a scene.
 * - more events, run by sceneFx.js: flash { color, strength, dur, bloom, vignette }, surge, lamp { slot, at,
 *   color, intensity, distance, dur, shape: hold | burst | alarm, to?, laps?, ease? } (to: it travels there), sparks { at, normal, count, scale, dust },
 *   shot { from, to, normal }, steam { strength, dur }. steam[] and fires[] list a scene's jets and fires.
 * - titles: { t, dur, title, place, style? } large title card; style 'sting' is centred and orange,
 *   'name' introduces a character low on the left.
 * Text is user facing: plain commas and periods only.
 */

import { RELAY_SHAFT } from '../world/scrubber/layout.js';
import { CROWN_SHAFT } from '../world/spine/layout.js';
import { ORIGIN_X as L5_X } from '../world/recovery/layout.js';
import { BASE_Z, POD_X, SPACE_Z } from './introSet.js';
import { L6_OUTRO } from './transitOutro.js';
import { L7_INTRO, L7_OUTRO } from './bulwarkScenes.js';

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
// 3. SENDOFF: Holt shoves the ASF charge out of the breach onto their cutter. About 13 s.
// Starts the moment the cart tips over the lip; the fall, the blast and the sinking are the real
// finale pieces (stackFinale.js) animating in the world, the camera only frames them.
// Breach x 114.3, y 10.5 to 14.5, z -20 to -16. Cutter deck y 2.2, bridge house x 117.2 to 122.6.
// ---------------------------------------------------------------------------------------------
const BLAST_T = 2.3; // fall 1.35 s, then three beeps on the deck (LANDED_HOLD)
const DECK_HIT = [116.6, 3.0, -18.0];

const SENDOFF = {
  id: 'sendoff',
  handoff: 'fade',
  fadeOut: 0.8,
  shots: [
    // 1. Flat on the cutter's foredeck, looking up the stack as the cart comes out of the hole at the lens.
    {
      dur: 1.35,
      cam: {
        pos: [[116.2, 2.9, -27.4], [116.3, 3.1, -26.4]],
        look: [[114.8, 12.4, -18.2], [115.6, 9.4, -18.1], [116.4, 3.4, -18.0]],
        fov: [58, 50, 44],
        roll: [0.12, 0.02],
        ease: 'in',
        sway: 0.006,
      },
    },
    // 2. Nose to the charge on the deck plates: three beeps, the lens closing in.
    {
      dur: BLAST_T - 1.35,
      cam: {
        pos: [[116.0, 2.8, -21.6], [116.1, 2.9, -20.2]],
        look: [DECK_HIT],
        fov: [40, 26],
        roll: [-0.05, -0.14],
        ease: 'in',
        sway: 0.004,
      },
    },
    // 3. Out on the basin: the hull goes up at the foot of the stack, the lens punched wide by the shock.
    {
      dur: 4.5,
      cam: {
        pos: [[136.0, 4.0, -36.0], [142.5, 7.0, -41.0], [146.0, 9.5, -44.0]],
        look: [[118.4, 7.0, -18.0], [118.0, 8.0, -17.6]],
        fov: [34, 54, 50, 47],
        roll: [0.1, -0.05, 0.02, 0],
        ease: 'out',
        sway: 0.02,
      },
    },
    // 4. From the breach, Holt's eye line: the wreck burning and rolling under.
    {
      dur: 5.9,
      cam: {
        pos: [[112.6, 12.0, -18.3], [113.7, 12.4, -17.7]],
        look: [[119.0, 2.6, -18.4], [120.0, -1.0, -17.6]],
        fov: [58, 48],
        roll: [-0.03, 0.02],
        sway: 0.01,
      },
    },
  ],
  actors: [],
  cues: [],
  subtitles: [
    { t: 0.1, dur: 2.6, speaker: 'ASF CUTTER', voice: 'sendoff_cutter_01', text: "Charge over the side! It's coming down on the deck!" },
    { t: 3.9, dur: 3.0, speaker: 'ASF CMDR VOSS', voice: 'sendoff_voss_01', text: 'All hands, off the cutter. Leave it.' },
    { t: 7.1, dur: 5.2, speaker: 'CONTROL', voice: 'sendoff_wren_01', text: 'You gave it back to them. Remind me never to leave anything on your deck, Holt.' },
  ],
  sfx: [
    { t: 1.35, name: 'chargeBeep', at: DECK_HIT, urgent: true },
    { t: 1.7, name: 'chargeBeep', at: DECK_HIT, urgent: true },
    { t: 2.0, name: 'chargeBeep', at: DECK_HIT, urgent: true },
    { t: BLAST_T, name: 'cutterBlast' },
  ],
  events: [
    { t: 1.35, name: 'shake', trauma: 0.45 },
    { t: 1.36, name: 'sparks', at: [116.4, 2.6, -18.6], normal: [0, 1, -0.6], count: 14, scale: 1.4, dust: 4 },
    { t: BLAST_T, name: 'shake', trauma: 1.35 },
    { t: BLAST_T, name: 'flash', color: '#ffd9a0', strength: 1.5, dur: 0.55, bloom: 1.5, vignette: 0.4 },
    { t: BLAST_T + 0.18, name: 'flash', color: '#ff6a18', strength: 0.4, dur: 1.5, bloom: 0.8 },
    { t: BLAST_T + 1.25, name: 'shake', trauma: 0.7 },
    { t: BLAST_T + 1.25, name: 'flash', color: '#ff8a30', strength: 0.35, dur: 0.6, bloom: 0.7 },
    { t: 6.9, name: 'shake', trauma: 0.4 },
  ],
  // Burning hull thrown clear, on top of the cutter's own fire (stackFinale.js).
  fires: [
    {
      t: BLAST_T,
      emitters: [
        { x: 117.4, y: 4.0, z: -18.0, size: 4.4, burst: 2.6 },
        { x: 120.4, y: 7.0, z: -13.0, size: 3.2, burst: 2.1 },
        { x: 119.2, y: 5.0, z: -25.0, size: 3.0, burst: 2.3 },
      ],
    },
    {
      t: BLAST_T + 1.25, // the magazine
      emitters: [
        { x: 119.6, y: 3.4, z: -9.0, size: 3.4, burst: 1.9 },
        { x: 120.4, y: 9.0, z: -20.4, size: 2.4, burst: 1.6 },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------------------------
// 4. OUTRO: Wren's crew door slams open, and Voss comes through the same tear Holt did. About 21 s.
// World space inside the NOW Lamp Stack (x 94.6 to 114, z -22 to -2): the crew door on its south wall
// (x 109.4 to 112.2, passage to z 4.6), the encased lighthouse at (104, -12) with the red band on its
// west face, the lamp deck at y 10.5 and the breach at x 114.3. Fades in from the sendoff's black.
// ---------------------------------------------------------------------------------------------
const SLAM_T = 2.75; // the hit in sfx-bulkhead-slam.mp3 is 3.6 s in, so it starts part way
const SURGE_T = 7.2; // the surge in sfx-temporal-breach.mp3 is 0.85 s in
const VOSS_T = 10.25;
const DIVE_T = 15.0;
const CLIMB_T = 17.1;
const hit = (t, from, to, normal, trauma = 0) => ({ t, from, to, normal, trauma });
// Fire from the lamp deck onto the crew door frame while Holt goes through it.
const DOOR_HITS = [
  hit(DIVE_T + 0.12, [107.0, 9.2, -13.0], [109.42, 1.9, -1.8], [1, 0, 0.5], 0.4),
  hit(DIVE_T + 0.32, [106.6, 9.0, -11.6], [112.18, 2.3, -1.75], [-1, 0, 0.5], 0.35),
  hit(DIVE_T + 0.5, [107.0, 9.2, -13.0], [110.2, 0.02, -2.6], [0, 1, 0], 0.35),
  hit(DIVE_T + 0.72, [106.6, 9.0, -11.6], [109.42, 1.2, -1.6], [1, 0, 0.6], 0.45),
  hit(DIVE_T + 0.9, [107.0, 9.2, -13.0], [111.6, 0.02, -1.1], [0, 1, 0], 0.4),
  hit(DIVE_T + 1.1, [106.6, 9.0, -11.6], [112.18, 1.5, -1.6], [-1, 0, 0.6], 0.5),
  hit(DIVE_T + 1.32, [107.0, 9.2, -13.0], [109.42, 2.4, -1.7], [1, 0, 0.6], 0.3),
];
// Warning fire off the deck at the end of the Voss shot.
const DECK_SHOTS = [
  hit(14.1, [111.0, 11.85, -19.3], [107.0, 9.0, -9.6], [0, 1, 0], 0.3),
  hit(14.35, [111.4, 11.85, -16.2], [107.0, 9.6, -9.0], [0, 1, 0], 0.3),
  hit(14.55, [111.0, 11.85, -19.3], [107.2, 9.2, -9.4], [0, 1, 0], 0.35),
  hit(14.75, [111.4, 11.85, -16.2], [107.0, 9.4, -9.2], [0, 1, 0], 0.35),
];
const fireEvents = (hits) =>
  hits.flatMap(({ t, from, to, normal, trauma }) => [
    { t, name: 'shot', from, to, normal },
    { t, name: 'sparks', at: to, normal, count: 12, scale: 1.35, dust: 3 },
    { t, name: 'shake', trauma },
  ]);

const OUTRO = {
  id: 'outro',
  handoff: 'blend',
  music: 'explore',
  fadeIn: 0.8,
  shots: [
    // 1. Low behind Holt as he strides at the crew door. It slams up and the orange comes out at him.
    {
      dur: 5.0,
      cam: {
        pos: [[109.2, 0.75, -13.4], [109.3, 0.95, -10.6], [109.5, 1.15, -8.4]],
        look: [[110.8, 1.5, -2.4], [110.9, 1.55, -1.2]],
        fov: [50, 46, 40],
        roll: [0.05, 0, -0.02],
        sway: 0.014,
      },
    },
    // 2. Round the foot of the encased lighthouse, the old red band overhead. The Escapement ticks twice.
    {
      dur: VOSS_T - 0.45 - 5.0,
      cam: {
        pos: [[97.9, 0.7, -5.9], [96.2, 0.8, -8.9], [95.9, 1.2, -12.4], [96.6, 1.8, -15.6]],
        look: [[100.8, 5.0, -11.6], [100.9, 6.1, -12.4]],
        fov: [60, 54, 44, 58, 52],
        roll: [-0.1, -0.04, 0.03, 0.1],
        sway: 0.01,
      },
    },
    // 3. The lamp deck at boot height. The breach tears, and Voss is standing in the firelight with two men.
    {
      dur: DIVE_T - (VOSS_T - 0.45),
      cam: {
        pos: [[107.9, 11.0, -14.9], [108.7, 11.05, -15.7], [109.5, 11.15, -16.5]],
        look: [[112.8, 12.1, -18.1], [112.6, 12.15, -18.0]],
        fov: [56, 47, 42, 37],
        roll: [0.09, 0.05, 0.03],
        ease: 'out',
        sway: 0.012,
      },
    },
    // 4. Whip cut: on the passage floor, looking back out. Holt comes through it head first under fire.
    {
      dur: CLIMB_T - DIVE_T,
      cam: {
        pos: [[111.5, 0.5, 3.7], [111.45, 0.45, 3.9]],
        look: [[108.4, 2.4, -2.4], [110.5, 1.2, -2.2], [110.6, 1.0, -1.6], [110.5, 0.7, 0.4]],
        fov: [72, 60, 58],
        roll: [0.3, 0.06, -0.08],
        ease: 'out',
        sway: 0.02,
      },
    },
    // 5. Off the glowing hatch, straight up past the lamp deck, to the wreck burning outside the breach.
    {
      dur: 4.4,
      cam: {
        pos: [[106.4, 2.4, -7.2], [106.0, 9.0, -6.9], [105.8, 14.2, -6.4]],
        look: [[110.8, 1.3, -1.6], [112.6, 7.0, -10.5], [116.6, 9.8, -18.2]],
        fov: [50, 60, 52],
        roll: [-0.05, 0.02, 0],
        ease: 'inOut',
        sway: 0.014,
      },
    },
  ],
  actors: [
    { id: 'holt', variant: 'holt', at: [110.5, 0, -11.2], yaw: 0, clip: 'Walk' },
    { t: VOSS_T, id: 'voss', variant: 'voss', at: [112.5, 10.5, -18.0], yaw: -1.05, clip: 'Idle_Gun_Pointing' },
    { t: VOSS_T, id: 'van1', variant: 'asf', at: [111.7, 10.5, -19.7], yaw: -0.75, clip: 'Idle_Gun_Pointing' },
    { t: VOSS_T, id: 'van2', variant: 'asf', at: [112.2, 10.5, -16.1], yaw: -1.35, clip: 'Idle_Gun_Pointing' },
  ],
  cues: [
    { t: 0, type: 'move', id: 'holt', path: [[110.8, 0, -4.6]], speed: 1.55, clip: 'Walk', after: 'Idle_Gun' },
    { t: 5.0, type: 'despawn', id: 'holt' },
    { t: 14.1, type: 'play', id: 'van1', clip: 'Idle_Gun_Shoot', fade: 0.05 },
    { t: 14.35, type: 'play', id: 'van2', clip: 'Idle_Gun_Shoot', fade: 0.05 },
    { t: 14.55, type: 'play', id: 'van1', clip: 'Idle_Gun_Shoot', fade: 0.05 },
    { t: 14.75, type: 'play', id: 'van2', clip: 'Idle_Gun_Shoot', fade: 0.05 },
    { t: DIVE_T, type: 'despawn', id: 'voss' },
    { t: DIVE_T, type: 'despawn', id: 'van1' },
    { t: DIVE_T, type: 'despawn', id: 'van2' },
    { t: DIVE_T, type: 'spawn', id: 'diver', variant: 'holt', at: [110.7, 0, -6.2], yaw: 0, clip: 'Run' },
    { t: DIVE_T, type: 'move', id: 'diver', path: [[110.5, 0, 2.6]], speed: 5.2, clip: 'Run' },
    { t: DIVE_T + 0.85, type: 'dive', id: 'diver', dur: 0.75, height: 0.75 },
    { t: CLIMB_T, type: 'despawn', id: 'diver' },
  ],
  subtitles: [
    { t: 0.4, dur: 4.15, speaker: 'CONTROL', voice: 'outro_wren_01', text: "Holt, you're through. Scrubber halls, behind that wall." },
    { t: 5.2, dur: 4.1, speaker: 'CONTROL', voice: 'outro_wren_03', text: 'Your Escapement ticked twice. Someone shifted with you.' },
    { t: 10.5, dur: 3.55, speaker: 'ASF CMDR VOSS', voice: 'outro_voss_01', text: 'Run, Holt. The second hand always catches up.' },
    { t: 14.15, dur: 4.6, speaker: 'ASF CMDR VOSS', voice: 'outro_voss_02', text: 'Seal the Scrubber intake. I want that watch off his wrist.' },
  ],
  sfx: [
    { t: SLAM_T - 2.2, name: 'bulkheadSlam', offset: 1.4, at: [110.8, 1.6, -1.8] },
    { t: SURGE_T - 1.35, name: 'tick' },
    { t: SURGE_T - 0.85, name: 'tick' },
    { t: SURGE_T - 0.85, name: 'temporalBreach' },
    { t: VOSS_T + 0.5, name: 'telegraph', at: [112.5, 11.8, -18.0] },
    { t: 13.8, name: 'telegraph', at: [111.7, 11.8, -19.7] },
    ...[...DECK_SHOTS, ...DOOR_HITS].map(({ t, from }) => ({ t, name: 'enemyShot', at: from })),
  ],
  events: [
    { t: 0, name: 'hook', id: 'outro_start' },
    // 1. The door.
    { t: 0.5, name: 'steam', strength: 0.45, dur: 1.5 },
    { t: SLAM_T, name: 'hook', id: 'door_slam' },
    { t: SLAM_T, name: 'shake', trauma: 0.8 },
    { t: SLAM_T, name: 'steam', strength: 1.5, dur: 0.2 },
    { t: SLAM_T, name: 'flash', color: '#ff8a2a', strength: 0.22, dur: 0.6, bloom: 0.6 },
    { t: SLAM_T, name: 'lamp', slot: 3, at: [110.8, 2.0, -0.6], color: '#ff7a1c', intensity: 130, distance: 18, dur: 5.0 - SLAM_T },
    { t: SLAM_T, name: 'sparks', at: [109.5, 2.9, -2.1], normal: [0.4, -0.2, -1], count: 12, scale: 1.3 },
    { t: SLAM_T, name: 'sparks', at: [112.1, 2.9, -2.1], normal: [-0.4, -0.2, -1], count: 12, scale: 1.3 },
    { t: 3.6, name: 'steam', strength: 0.8, dur: 1.0 },
    // 2. The surge: teal, then gold.
    { t: 5.0, name: 'lamp', slot: 2, at: [97.4, 2.0, -11.0], color: '#ffb066', intensity: 46, distance: 14, dur: 4.8 },
    { t: SURGE_T, name: 'surge' },
    { t: SURGE_T, name: 'shake', trauma: 1.0 },
    { t: SURGE_T, name: 'flash', color: '#46e8e0', strength: 0.95, dur: 0.5, bloom: 1.3, vignette: 0.85 },
    { t: SURGE_T, name: 'lamp', slot: 0, at: [98.4, 5.2, -12.2], color: '#46e8e0', intensity: 260, distance: 24, dur: 0.6, shape: 'burst' },
    { t: SURGE_T + 0.34, name: 'flash', color: '#f4b942', strength: 0.75, dur: 1.0, bloom: 1.1, vignette: 0.7 },
    { t: SURGE_T + 0.34, name: 'lamp', slot: 1, at: [98.4, 5.8, -12.6], color: '#ffc04a', intensity: 220, distance: 24, dur: 1.4, shape: 'burst' },
    { t: SURGE_T + 0.7, name: 'shake', trauma: 0.6 },
    // 3. Voss.
    { t: VOSS_T, name: 'surge' },
    { t: VOSS_T, name: 'shake', trauma: 0.9 },
    { t: VOSS_T, name: 'flash', color: '#8ff4ec', strength: 1.2, dur: 0.6, bloom: 1.5, vignette: 0.7 },
    { t: VOSS_T, name: 'lamp', slot: 1, at: [113.0, 12.4, -18.0], color: '#5cefe6', intensity: 170, distance: 16, dur: 0.9, shape: 'burst' },
    { t: VOSS_T - 0.45, name: 'lamp', slot: 0, at: [113.6, 11.6, -18.9], color: '#ff6a1c', intensity: 60, distance: 14, dur: DIVE_T - VOSS_T + 0.45, shape: 'alarm' },
    { t: VOSS_T + 0.05, name: 'lamp', slot: 2, at: [109.6, 12.6, -16.0], color: '#ffb27a', intensity: 26, distance: 9, dur: DIVE_T - VOSS_T - 0.05 },
    { t: VOSS_T + 0.02, name: 'sparks', at: [112.6, 11.4, -17.4], normal: [-1, 0.4, 0.4], count: 16, scale: 1.5 },
    { t: VOSS_T + 0.06, name: 'sparks', at: [111.8, 11.2, -19.4], normal: [-1, 0.5, 0], count: 12, scale: 1.4 },
    { t: VOSS_T + 0.1, name: 'sparks', at: [112.2, 11.2, -16.3], normal: [-1, 0.5, 0], count: 12, scale: 1.4 },
    ...fireEvents(DECK_SHOTS),
    // 4. The dive.
    { t: DIVE_T, name: 'steam', strength: 0.7, dur: 0.1 },
    { t: DIVE_T, name: 'lamp', slot: 3, at: [110.9, 2.5, 0.8], color: '#ff7a1c', intensity: 70, distance: 14, dur: 6.5, shape: 'alarm' },
    { t: DIVE_T, name: 'lamp', slot: 2, at: [110.8, 3.0, -4.6], color: '#ffa050', intensity: 40, distance: 12, dur: CLIMB_T - DIVE_T },
    ...fireEvents(DOOR_HITS),
    // 5. The climb. The wreck is held half under, burning, until the scene is over.
    { t: CLIMB_T, name: 'hook', id: 'wreck_on' },
    { t: CLIMB_T, name: 'steam', strength: 1.1, dur: 0.5 },
    { t: CLIMB_T, name: 'lamp', slot: 1, at: [115.4, 11.6, -18.0], color: '#ff6a1c', intensity: 150, distance: 24, dur: 4.4, shape: 'alarm' },
    { t: 18.9, name: 'shake', trauma: 0.45 },
    { t: 18.9, name: 'flash', color: '#ff8a30', strength: 0.18, dur: 0.8, bloom: 0.6, vignette: 0.6 },
  ],
  titles: [{ t: 18.9, dur: 2.5, style: 'sting', title: 'THE SCRUBBER HALLS', place: 'NEXT SHIFT' }],
  // Haze off the crew passage: low across the floor, and up the front of the door frame.
  steam: [
    { x: 109.7, y: 0.25, z: -1.4, dir: [-0.25, 0.12, -1], length: 3.6, size: 0.55, spread: 0.6, rate: 0.42, color: '#ff9a4c', opacity: 0.16 },
    { x: 111.9, y: 0.25, z: -1.4, dir: [0.2, 0.12, -1], length: 3.4, size: 0.55, spread: 0.6, rate: 0.4, color: '#ff9a4c', opacity: 0.16 },
    { x: 110.8, y: 2.7, z: -1.6, dir: [0, 0.6, -0.8], length: 2.6, size: 0.5, spread: 0.7, rate: 0.5, color: '#ffb27a', opacity: 0.15 },
    { x: 109.4, y: 2.6, z: -2.1, dir: [-0.9, 0.2, -0.5], length: 2.2, size: 0.3, spread: 0.2, rate: 0.9, color: '#ffd0a8', opacity: 0.22 },
    { x: 112.2, y: 2.6, z: -2.1, dir: [0.9, 0.2, -0.5], length: 1.6, size: 0.3, spread: 0.2, rate: 0.9, color: '#ffd0a8', opacity: 0.22 },
  ],
};

// ---------------------------------------------------------------------------------------------
// Levels 2 and 3: the endings. Both finish in a lift well (liftShaft.js) and fade into the end card.
// ---------------------------------------------------------------------------------------------
/** Sparks off both guide rails, level with a car gathering speed from one height to another. */
const railSparks = (shaft, t0, dur, from, to, n) =>
  Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) / n;
    const side = i % 2 ? 1 : -1;
    return {
      t: t0 + u * dur, name: 'sparks', at: [shaft.x + side * 2.5, shaft.y + from + (to - from) * u * u + 0.4, 0.3],
      normal: [-side, to > from ? -0.6 : 0.6, 0.5], count: 10, scale: 1.7,
    };
  });

// ---------------------------------------------------------------------------------------------
// 5. LEVEL 2 OUTRO, RELAY AIRLOCK ASCENT. About 17 s.
// The relay airlock (x 505.2 to 512, z -2.4 to 2.4, door at x 504.9) shuts on Voss's breach squad, the cuff
// shows Holt 2411 for a second, and the relay lift goes up. Dr. Sato speaks for the first time.
// ---------------------------------------------------------------------------------------------
const L2_SLAM = 2.75;
const L2_FLASH = 6.9; // 2411, for just under a second
const L2_BACK = 7.75;
const L2_GO = 8.8;
const L2_RIDE = 12.1;
const L2_TOP = 14.0;
const L2_END = 17.6;
const L2_SQUAD_SHOTS = [
  hit(1.0, [497.6, 1.45, -2.0], [507.6, 1.9, -2.38], [0, 0, 1], 0.25),
  hit(1.35, [497.4, 1.45, 2.2], [508.6, 1.3, 2.38], [0, 0, -1], 0.3),
  hit(1.7, [499.8, 1.45, -2.0], [505.3, 2.6, -1.7], [-1, 0, 0.4], 0.3),
  hit(2.05, [499.4, 1.45, 2.0], [509.6, 2.1, -2.38], [0, 0, 1], 0.35),
];

const L2_OUTRO = {
  id: 'l2_outro',
  handoff: 'fade',
  music: 'rimClimax',
  fadeOut: 0.6,
  shots: [
    // 1. From the back of the airlock, over Holt: the breach squad is coming in at a run.
    {
      dur: 2.35,
      cam: {
        pos: [[511.0, 0.8, 1.5], [510.3, 0.95, 1.2]],
        look: [[503.6, 1.5, -0.3], [502.6, 1.4, -0.2]],
        fov: [58, 42],
        roll: [0.07, 0],
        ease: 'in',
        sway: 0.02,
      },
    },
    // 2. Down at the sill: the door comes down in the first man's face. Sparks and steam across the lens.
    {
      dur: 2.45,
      cam: {
        pos: [[508.0, 0.55, 1.35], [507.4, 0.7, 1.15]],
        look: [[504.9, 1.9, -0.2], [504.9, 1.35, 0]],
        fov: [66, 50],
        roll: [-0.12, 0.02],
        ease: 'out',
        sway: 0.012,
      },
    },
    // 3. Holt and the cuff. A stranger's voice, then 2411 for one second, then 2650 again.
    {
      dur: L2_GO - 4.8,
      cam: {
        pos: [[510.7, 1.45, -1.4], [510.2, 1.55, -1.1], [509.9, 1.6, -0.95]],
        look: [[508.2, 1.35, -0.1], [508.2, 1.5, -0.1]],
        fov: [46, 38, 50, 36],
        roll: [0.02, -0.03, 0],
        sway: 0.01,
      },
    },
    // 4. The foot of the well, under the car, as the drive lights and it goes.
    {
      dur: L2_RIDE - L2_GO,
      cam: {
        pos: [[RELAY_SHAFT.x - 2.6, 0.5, 2.6], [RELAY_SHAFT.x - 2.4, 0.7, 2.4]],
        look: [[RELAY_SHAFT.x + 0.4, 3.2, -0.6], [RELAY_SHAFT.x + 0.6, 9, -0.6], [RELAY_SHAFT.x + 0.4, 20, -0.4]],
        fov: [78, 64],
        roll: [0.1, -0.04],
        sway: 0.02,
      },
    },
    // 5. Inside the car, the marker lights going down past Holt.
    {
      dur: L2_TOP - L2_RIDE,
      cam: {
        pos: [[506.3, 1.2, 1.3], [506.6, 1.35, 1.1]],
        look: [[508.3, 1.5, -0.2]],
        fov: [44, 38],
        roll: [-0.03, 0.03],
        sway: 0.03,
      },
    },
    // 6. The head of the well: the car comes up at the lens.
    {
      dur: L2_END - L2_TOP,
      cam: {
        pos: [[RELAY_SHAFT.x + 2.3, 41.5, 1.9], [RELAY_SHAFT.x + 1.9, 42.5, 1.6]],
        look: [[RELAY_SHAFT.x - 0.4, 12, -0.4], [RELAY_SHAFT.x - 0.2, 26, -0.2]],
        fov: [60, 74],
        roll: [0.12, -0.05],
        ease: 'in',
        sway: 0.02,
      },
    },
  ],
  actors: [
    { id: 'holt', variant: 'holt', at: [505.9, 0, 0.1], yaw: HALF_PI, clip: 'Run' },
    { id: 'b1', variant: 'asf', at: [495.4, 0, -2.4], yaw: HALF_PI, clip: 'Run_Shoot' },
    { id: 'b2', variant: 'asf', at: [495.0, 0, 2.6], yaw: HALF_PI, clip: 'Run_Shoot' },
    { id: 'b3', variant: 'asf', at: [494.8, 0, -0.4], yaw: HALF_PI, clip: 'Run' },
  ],
  cues: [
    { t: 0, type: 'move', id: 'holt', path: [[508.2, 0, -0.1]], speed: 3.0, clip: 'Run', after: 'Idle_Gun' },
    { t: 0.85, type: 'face', id: 'holt', yaw: -HALF_PI },
    { t: 0, type: 'move', id: 'b1', path: [[500.4, 0, -2.0], [503.9, 0, -0.3]], speed: 3.5, clip: 'Run_Shoot', after: 'Idle_Gun_Pointing' },
    { t: 0, type: 'move', id: 'b2', path: [[500.6, 0, 2.0], [502.8, 0, 1.2]], speed: 3.3, clip: 'Run_Shoot', after: 'Idle_Gun_Pointing' },
    { t: 0.2, type: 'move', id: 'b3', path: [[499.4, 0, -0.4]], speed: 3.2, clip: 'Run', after: 'Idle_Gun_Pointing' },
    { t: 4.8, type: 'despawn', id: 'b1' },
    { t: 4.8, type: 'despawn', id: 'b2' },
    { t: 4.8, type: 'despawn', id: 'b3' },
    { t: 4.8, type: 'face', id: 'holt', lookAt: [510.4, 0, -0.7] },
    { t: L2_FLASH + 0.1, type: 'play', id: 'holt', clip: 'HitRecieve', timeScale: 0.7 },
    { t: L2_BACK + 0.2, type: 'play', id: 'holt', clip: 'Idle_Gun', fade: 0.4 },
    { t: L2_RIDE, type: 'face', id: 'holt', lookAt: [506.0, 0, 0.9] },
  ],
  subtitles: [
    { t: 0.2, dur: 2.5, speaker: 'ASF CMDR VOSS', voice: 'l2_outro_voss_01', text: 'Breach squad, take that lift. He does not reach the Spine.' },
    { t: 3.3, dur: 2.2, speaker: 'CONTROL', voice: 'l2_outro_wren_01', text: 'Airlock is sealed. Let them knock.' },
    { t: 5.6, dur: 3.1, speaker: 'DR SATO', voice: 'l2_outro_sato_01', text: 'Sergeant Holt? Aiko Sato, Dig Nine. Do not touch the cuff.' },
    { t: 8.9, dur: 3.1, speaker: 'CONTROL', voice: 'l2_outro_wren_02', text: 'Sato dug it up. If she is scared of it, listen. Going up.' },
    { t: 12.2, dur: 3.2, speaker: 'DR SATO', voice: 'l2_outro_sato_02', text: 'For one second you stood in 2411. And somebody there saw you.' },
  ],
  sfx: [
    ...L2_SQUAD_SHOTS.map(({ t, from }) => ({ t, name: 'enemyShot', at: from })),
    { t: L2_SLAM - 2.0, name: 'bulkheadSlam', offset: 1.6, at: [504.9, 1.7, 0] },
    { t: 3.75, name: 'explosion', size: 0.5, at: [503.6, 1.2, 0.2] },
    { t: L2_FLASH - 0.95, name: 'tick' },
    { t: L2_FLASH - 0.45, name: 'tick' },
    { t: L2_FLASH - 0.85, name: 'temporalBreach' },
    { t: L2_BACK, name: 'tick' },
    { t: L2_GO, name: 'scrubberPurge', volume: 0.8, offset: 0.4 },
  ],
  events: [
    { t: 0, name: 'hook', id: 'airlock_hold' },
    { t: 0, name: 'lamp', slot: 1, at: [509.8, 3.0, 0.4], color: '#6af0e6', intensity: 26, distance: 9, dur: L2_FLASH },
    { t: 0, name: 'lamp', slot: 0, at: [502.4, 3.4, 0.4], color: '#ff5a1c', intensity: 90, distance: 15, dur: 4.8, shape: 'alarm' },
    { t: 0.3, name: 'steam', strength: 0.4, dur: 0.6 },
    ...fireEvents(L2_SQUAD_SHOTS),
    // The door.
    { t: L2_SLAM - 0.16, name: 'hook', id: 'airlock_slam' },
    { t: L2_SLAM + 0.1, name: 'shake', trauma: 1.15 },
    { t: L2_SLAM + 0.1, name: 'steam', strength: 1.5, dur: 0.15 },
    { t: L2_SLAM + 0.1, name: 'flash', color: '#ffb066', strength: 0.35, dur: 0.5, bloom: 0.9, vignette: 0.5 },
    { t: L2_SLAM + 0.1, name: 'sparks', at: [505.2, 0.12, -0.9], normal: [1, 0.7, 0.2], count: 18, scale: 1.6, dust: 4 },
    { t: L2_SLAM + 0.1, name: 'sparks', at: [505.2, 0.12, 0.6], normal: [1, 0.8, 0.3], count: 18, scale: 1.6, dust: 4 },
    { t: L2_SLAM + 0.24, name: 'sparks', at: [505.3, 3.0, 1.5], normal: [1, -0.4, -0.2], count: 14, scale: 1.4 },
    // They try it once from outside.
    { t: 3.75, name: 'shake', trauma: 0.7 },
    { t: 3.75, name: 'sparks', at: [505.25, 1.5, -0.5], normal: [1, 0.2, 0.3], count: 14, scale: 1.4, dust: 3 },
    { t: 3.75, name: 'flash', color: '#ff7a2a', strength: 0.16, dur: 0.4, bloom: 0.5 },
    { t: 4.0, name: 'steam', strength: 0.55, dur: 0.9 },
    // 2411.
    { t: L2_FLASH, name: 'hook', id: 'flash_then' },
    { t: L2_FLASH, name: 'surge' },
    { t: L2_FLASH, name: 'shake', trauma: 0.8 },
    { t: L2_FLASH, name: 'flash', color: '#f4b942', strength: 0.85, dur: 0.55, bloom: 1.2, vignette: 0.6 },
    { t: L2_FLASH, name: 'lamp', slot: 1, at: [509.6, 2.8, -0.8], color: '#ffd9a0', intensity: 40, distance: 12, dur: L2_BACK - L2_FLASH },
    { t: L2_FLASH, name: 'steam', strength: 0, dur: 0.05 },
    { t: L2_BACK, name: 'hook', id: 'flash_now' },
    { t: L2_BACK, name: 'surge' },
    { t: L2_BACK, name: 'shake', trauma: 0.6 },
    { t: L2_BACK, name: 'flash', color: '#46e8e0', strength: 0.75, dur: 0.6, bloom: 1.1, vignette: 0.7 },
    { t: L2_BACK, name: 'lamp', slot: 1, at: [509.8, 2.6, -0.8], color: '#6af0e6', intensity: 30, distance: 10, dur: L2_GO - L2_BACK },
    // The lift goes.
    { t: L2_GO, name: 'hook', id: 'lift_launch' },
    { t: L2_GO, name: 'steam', strength: 1.3, dur: 0.1 },
    { t: L2_GO, name: 'shake', trauma: 0.85 },
    { t: L2_GO, name: 'flash', color: '#ff9a4a', strength: 0.25, dur: 0.7, bloom: 0.8 },
    { t: L2_GO, name: 'lamp', slot: 0, at: [RELAY_SHAFT.x, 1.2, 0], to: [RELAY_SHAFT.x, 34, 0], ease: 'in', color: '#ff8a3a', intensity: 120, distance: 20, dur: L2_RIDE - L2_GO },
    { t: L2_GO, name: 'lamp', slot: 1, at: [RELAY_SHAFT.x - 1.6, 1.6, 2.4], color: '#ff9a4a', intensity: 30, distance: 9, dur: L2_RIDE - L2_GO, shape: 'burst' },
    { t: L2_GO, name: 'lamp', slot: 2, at: [RELAY_SHAFT.x + 1, 12, 1], color: '#5cdcf0', intensity: 120, distance: 22, dur: L2_RIDE - L2_GO },
    ...railSparks(RELAY_SHAFT, L2_GO, L2_RIDE - L2_GO, 1.4, 38, 14),
    { t: 10.2, name: 'shake', trauma: 0.6 },
    // Inside: the lights of the well run down the walls.
    { t: L2_RIDE, name: 'shake', trauma: 0.6 },
    { t: L2_RIDE, name: 'steam', strength: 0.35, dur: 0.1 },
    { t: L2_RIDE, name: 'lamp', slot: 1, at: [507.4, 4.6, 1.5], to: [507.4, -1.4, 1.5], laps: 6, color: '#8ff4ec', intensity: 46, distance: 8, dur: L2_TOP - L2_RIDE },
    { t: L2_RIDE, name: 'lamp', slot: 0, at: [509.6, 2.9, -0.6], color: '#ffb27a', intensity: 14, distance: 7, dur: L2_TOP - L2_RIDE },
    { t: 13.2, name: 'shake', trauma: 0.55 },
    // Up at the lens.
    { t: L2_TOP, name: 'hook', id: 'lift_arrive' },
    { t: L2_TOP, name: 'lamp', slot: 1, at: [RELAY_SHAFT.x + 1.4, 8, 1.4], to: [RELAY_SHAFT.x + 1.4, 41, 1.4], ease: 'in', color: '#6af0e6', intensity: 130, distance: 20, dur: L2_END - L2_TOP },
    { t: L2_TOP, name: 'lamp', slot: 2, at: [RELAY_SHAFT.x - 1, 36, -1], color: '#ffb066', intensity: 110, distance: 22, dur: L2_END - L2_TOP },
    ...railSparks(RELAY_SHAFT, L2_TOP, L2_END - L2_TOP, 2, 36, 14),
    { t: 16.6, name: 'shake', trauma: 0.9 },
    { t: 17.0, name: 'flash', color: '#8ff4ec', strength: 0.6, dur: 0.6, bloom: 1.2 },
  ],
  titles: [{ t: 15.5, dur: 2.0, style: 'sting', title: 'THE SPINE', place: 'NEXT SHIFT' }],
  steam: [
    { x: 505.4, y: 3.2, z: -1.9, dir: [1, -0.5, 0.5], length: 3.0, size: 0.4, spread: 0.3, rate: 1.1, opacity: 0.3, color: '#dfe8ea' },
    { x: 505.4, y: 3.2, z: 1.9, dir: [1, -0.5, -0.5], length: 3.0, size: 0.4, spread: 0.3, rate: 1.2, opacity: 0.3, color: '#ffd8b0' },
    { x: 505.6, y: 0.15, z: 0.2, dir: [1, 0.12, 0.3], length: 2.6, size: 0.45, spread: 0.9, rate: 0.8, opacity: 0.22, color: '#ffc8a0' },
    { x: 511.4, y: 0.2, z: -1.6, dir: [-0.4, 1, 0.2], length: 1.8, size: 0.35, spread: 0.4, rate: 0.5, opacity: 0.14 },
    ...[[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]].map(([dx, dz]) => ({ x: RELAY_SHAFT.x + dx, y: 0.2, z: dz, dir: [dx * 0.25, 0.55, dz * 0.25], length: 3.4, size: 0.8, spread: 0.8, rate: 0.7, opacity: 0.2, color: '#ffc49a' })),
  ],
};

// ---------------------------------------------------------------------------------------------
// 6. LEVEL 3 OUTRO, CROWN LIFT EXTRACTION. About 27 s.
// The crown (x 906.6 to 930, z -13 to 13, floor y 18.4), its manifold at (920, 0), the north service lock at
// (924, -13.3) and the lift car (x 930.6 to 935.6). Okafor pulls Holt into the lift, Voss closes in, and
// Colonel Garrick walks out of the storm and takes the hunt off him.
// ---------------------------------------------------------------------------------------------
const C = 18.4;
const L3_BLACKOUT = 6.0;
const L3_REVEAL = 6.5;
const L3_FACE_OFF = 10.6;
const L3_VOSS = 13.3;
const L3_CALL = 15.3;
const L3_CAR = 19.2;
const L3_SLAM = 20.6;
const L3_DROP = 22.2;
const L3_UNDER = 24.7;
const L3_END = 27.4;
const GARRICK_MARK = [924.2, C, -4.4];
const L3_COVER_SHOTS = [
  hit(1.0, [932.5, C + 1.45, 0.75], [922.1, C + 1.9, 1.1], [1, 0.2, 0.3], 0.2),
  hit(1.3, [932.5, C + 1.45, 0.75], [922.2, C + 1.2, 1.2], [1, 0.2, 0.3], 0.2),
  hit(1.75, [932.5, C + 1.45, 0.75], [926.1, C + 1.1, 2.2], [1, 0.6, 0], 0.25),
  hit(2.2, [932.5, C + 1.45, 0.75], [922.1, C + 1.6, 1.0], [1, 0.2, 0.3], 0.2),
];
/** Lightning through the crown skylights: a white wash, a hard lamp from above and the thunder. */
const lightning = (t, power = 1) => [
  { t, name: 'flash', color: '#cfe2ff', strength: 0.5 * power, dur: 0.35, bloom: 0.9 * power, vignette: 0.3 },
  { t, name: 'lamp', slot: 3, at: [921, C + 9, 5], color: '#d6e6ff', intensity: 520 * power, distance: 40, dur: 0.5, shape: 'burst' },
  { t: t + 0.12, name: 'shake', trauma: 0.55 * power },
];

const L3_OUTRO = {
  id: 'l3_outro',
  handoff: 'fade',
  music: 'rimClimax',
  fadeOut: 0.6,
  shots: [
    // 1. Behind Holt on the run to the lift. A trooper in the car is firing past him, at the ASF.
    {
      dur: 3.1,
      cam: {
        pos: [[924.4, C + 0.7, 0.95], [927.6, C + 1.05, 0.55], [928.7, C + 1.3, 0.3]],
        look: [[932.8, C + 1.4, -0.1], [933.0, C + 1.5, 0.1]],
        fov: [60, 48, 40],
        roll: [0.08, -0.03, 0],
        ease: 'out',
        sway: 0.03,
      },
    },
    // 2. From inside the car, between Okafor and Holt: Voss walking in with his men.
    {
      dur: L3_REVEAL - 3.1,
      cam: {
        pos: [[935.0, C + 1.75, 0.15], [934.5, C + 1.65, 0.1]],
        look: [[925, C + 1.35, 0.9], [924.4, C + 1.4, 0.15]],
        fov: [50, 27],
        roll: [-0.04, 0.02],
        sway: 0.016,
      },
    },
    // 3. The north service lock. Boots in the steam, then the whole of him against the light.
    {
      dur: L3_FACE_OFF - L3_REVEAL,
      cam: {
        pos: [[925.3, C + 0.22, -6.9], [925.2, C + 0.35, -6.5], [925.1, C + 0.62, -6.0]],
        look: [[924.0, C + 0.5, -12.6], [924.0, C + 1.0, -11.0], [924.1, C + 1.45, -9.2]],
        fov: [26, 33, 38],
        roll: [0.05, 0],
        ease: 'inOut',
        sway: 0.008,
      },
    },
    // 4. Face to face across the crown, the manifold venting behind them.
    {
      dur: L3_VOSS - L3_FACE_OFF,
      cam: {
        pos: [[929.4, C + 1.3, -2.9], [929.0, C + 1.4, -2.0]],
        look: [[924.2, C + 1.35, -2.0]],
        fov: [44, 40],
        roll: [0.03, -0.01],
        ease: 'out',
        sway: 0.014,
      },
    },
    // 5. Over Garrick's shoulder: Voss gives way.
    {
      dur: L3_CALL - L3_VOSS,
      cam: {
        pos: [[925.1, C + 1.85, -5.9], [925.0, C + 1.8, -5.6]],
        look: [[924.4, C + 1.5, 0.4]],
        fov: [34, 29],
        sway: 0.01,
      },
    },
    // 6. Close on the visor as he turns to the lift and calls Holt by name.
    {
      dur: L3_CAR - L3_CALL,
      cam: {
        pos: [[927.3, C + 1.4, -2.7], [926.7, C + 1.5, -3.0]],
        look: [[924.2, C + 1.6, -4.4], [924.2, C + 1.66, -4.4]],
        fov: [36, 25],
        roll: [0.04, 0],
        sway: 0.007,
      },
    },
    // 7. Back in the car. Okafor hits the door, and it comes down on the Colonel walking at them.
    {
      dur: L3_DROP - L3_CAR,
      cam: {
        pos: [[935.0, C + 1.35, -0.1], [934.6, C + 1.45, 0.0]],
        look: [[928, C + 1.4, 0.0], [930.3, C + 1.3, 0.0]],
        fov: [56, 46],
        roll: [0.05, -0.02],
        sway: 0.02,
      },
    },
    // 8. The head of the well: the car drops out from under the lens.
    {
      dur: L3_UNDER - L3_DROP,
      cam: {
        pos: [[CROWN_SHAFT.x + 2.4, 43.5, 2.0], [CROWN_SHAFT.x + 2.2, 42.0, 1.8]],
        look: [[CROWN_SHAFT.x - 0.4, 34, -0.4], [CROWN_SHAFT.x - 0.3, 14, -0.3]],
        fov: [72, 58],
        roll: [-0.1, 0.08],
        ease: 'in',
        sway: 0.03,
      },
    },
    // 9. The foot of it: the drive lights coming down at us, all the way to black.
    {
      dur: L3_END - L3_UNDER,
      cam: {
        pos: [[CROWN_SHAFT.x - 2.5, 0.6, 2.4], [CROWN_SHAFT.x - 2.3, 0.4, 2.2]],
        look: [[CROWN_SHAFT.x + 0.3, 18, -0.4], [CROWN_SHAFT.x + 0.3, 10, -0.4]],
        fov: [60, 80],
        roll: [0.08, -0.06],
        ease: 'in',
        sway: 0.02,
      },
    },
  ],
  actors: [
    { id: 'holt', variant: 'holt', at: [926.2, C, -0.35], yaw: HALF_PI, clip: 'Run' },
    { id: 'okafor', variant: 'okafor', at: [932.0, C, 0.8], yaw: -HALF_PI, clip: 'Idle_Gun_Pointing' },
    { t: 3.1, id: 'voss', variant: 'voss', at: [923.8, C, 2.9], yaw: 2.6, clip: 'Walk' },
    { t: 3.1, id: 's1', variant: 'asf', at: [923.4, C, 6.6], yaw: 2.2, clip: 'Run_Shoot' },
    { t: 3.1, id: 's2', variant: 'asf', at: [923.2, C, -4.6], yaw: 0.6, clip: 'Run_Shoot' },
    { t: L3_REVEAL, id: 'garrick', variant: 'garrick', at: [924.0, C, -15.0], yaw: 0, clip: 'Walk' },
    { t: L3_REVEAL, id: 'g1', variant: 'asf', at: [922.9, C, -16.8], yaw: 0, clip: 'Walk' },
    { t: L3_REVEAL, id: 'g2', variant: 'asf', at: [925.2, C, -17.2], yaw: 0, clip: 'Walk' },
  ],
  cues: [
    { t: 0, type: 'move', id: 'holt', path: [[930.2, C, -0.45], [933.2, C, -0.75]], speed: 3.7, clip: 'Run', after: 'Idle_Gun' },
    ...L3_COVER_SHOTS.map(({ t }) => ({ t, type: 'play', id: 'okafor', clip: 'Idle_Gun_Shoot', fade: 0.05 })),
    { t: 2.1, type: 'face', id: 'holt', yaw: -HALF_PI },
    // Voss and his two.
    { t: 3.1, type: 'move', id: 'voss', path: [[924.4, C, 0.15]], speed: 1.3, clip: 'Walk', after: 'Idle_Gun_Pointing' },
    { t: 3.1, type: 'move', id: 's1', path: [[924.9, C, 2.6]], speed: 2.4, clip: 'Run_Shoot', after: 'Idle_Gun_Pointing' },
    { t: 3.1, type: 'move', id: 's2', path: [[924.6, C, -1.7]], speed: 2.0, clip: 'Run_Shoot', after: 'Idle_Gun_Pointing' },
    { t: 5.2, type: 'face', id: 'voss', yaw: HALF_PI },
    { t: L3_REVEAL, type: 'face', id: 'voss', yaw: Math.PI },
    { t: L3_REVEAL, type: 'despawn', id: 's2' },
    // Garrick comes in at a walk. He does not hurry.
    { t: L3_REVEAL, type: 'move', id: 'garrick', path: [[924.0, C, -8.9]], speed: 1.55, clip: 'Walk', after: 'Idle_Gun' },
    { t: L3_REVEAL + 0.2, type: 'move', id: 'g1', path: [[922.7, C, -10.6]], speed: 1.6, clip: 'Walk', after: 'Idle_Gun' },
    { t: L3_REVEAL + 0.3, type: 'move', id: 'g2', path: [[925.5, C, -11.2]], speed: 1.6, clip: 'Walk', after: 'Idle_Gun' },
    { t: L3_FACE_OFF, type: 'spawn', id: 'garrick', variant: 'garrick', at: [924.2, C, -5.6], yaw: 0, clip: 'Walk' },
    { t: L3_FACE_OFF, type: 'move', id: 'garrick', path: [GARRICK_MARK], speed: 1.4, clip: 'Walk', after: 'Idle_Gun' },
    { t: L3_FACE_OFF, type: 'spawn', id: 'g1', variant: 'asf', at: [922.6, C, -6.6], yaw: 0, clip: 'Idle_Gun_Pointing' },
    { t: L3_FACE_OFF, type: 'spawn', id: 'g2', variant: 'asf', at: [925.6, C, -7.4], yaw: 0, clip: 'Idle_Gun_Pointing' },
    { t: L3_FACE_OFF, type: 'spawn', id: 'voss', variant: 'voss', at: [924.4, C, 0.5], yaw: Math.PI, clip: 'Idle_Gun_Pointing' },
    { t: 12.2, type: 'play', id: 'voss', clip: 'Idle_Gun', fade: 0.5 },
    { t: 12.4, type: 'play', id: 's1', clip: 'Idle_Gun', fade: 0.4 },
    ...['g1', 'g2'].map((id) => ({ t: L3_VOSS, type: 'play', id, clip: 'Idle_Gun', fade: 0.4 })),
    { t: L3_CALL - 0.1, type: 'face', id: 'garrick', lookAt: [932, C, -1.2] },
    // The car: he keeps coming until the door is down.
    { t: L3_CAR, type: 'despawn', id: 'voss' },
    { t: L3_CAR, type: 'despawn', id: 's1' },
    { t: L3_CAR, type: 'spawn', id: 'holt', variant: 'holt', at: [932.9, C, -0.95], yaw: -HALF_PI, clip: 'Idle_Gun' },
    { t: L3_CAR, type: 'spawn', id: 'okafor', variant: 'okafor', at: [932.3, C, 1.0], yaw: -HALF_PI, clip: 'Idle_Gun_Pointing' },
    { t: L3_CAR, type: 'spawn', id: 'garrick', variant: 'garrick', at: [925.4, C, 0.0], yaw: HALF_PI, clip: 'Walk' },
    { t: L3_CAR, type: 'move', id: 'garrick', path: [[928.6, C, 0.0]], speed: 1.6, clip: 'Walk', after: 'Idle_Gun' },
    { t: L3_CAR, type: 'spawn', id: 'g1', variant: 'asf', at: [924.4, C, -0.9], yaw: HALF_PI, clip: 'Idle_Gun_Pointing' },
    { t: L3_CAR, type: 'spawn', id: 'g2', variant: 'asf', at: [924.6, C, 0.9], yaw: HALF_PI, clip: 'Idle_Gun_Pointing' },
    ...['holt', 'okafor', 'garrick', 'g1', 'g2'].map((id) => ({ t: L3_DROP, type: 'despawn', id })),
  ],
  subtitles: [
    { t: 0.3, dur: 2.7, speaker: 'CPL OKAFOR', voice: 'l3_outro_okafor_01', text: "Sarge! It's Dez! Get in, get in, I've got you!" },
    { t: 3.3, dur: 2.7, speaker: 'ASF CMDR VOSS', voice: 'l3_outro_voss_01', text: 'There is no more up, Holt. Take the arm.' },
    { t: 10.7, dur: 2.6, speaker: 'ASF COL GARRICK', voice: 'l3_outro_garrick_01', text: 'Lower it, Commander. Fourth Company has the hunt.' },
    { t: 13.4, dur: 1.8, speaker: 'ASF CMDR VOSS', voice: 'l3_outro_voss_02', text: 'He is mine, Colonel.' },
    { t: 15.4, dur: 3.7, speaker: 'ASF COL GARRICK', voice: 'l3_outro_garrick_02', text: 'He was my sergeant first. Come in, Vaughn, while it is still me asking.' },
    { t: 19.3, dur: 2.6, speaker: 'CPL OKAFOR', voice: 'l3_outro_okafor_02', text: 'Not today, sir. Wren, drop us! Now!' },
    { t: 22.3, dur: 2.9, speaker: 'CONTROL', voice: 'l3_outro_wren_01', text: 'Old Harbour it is. He trained you, Holt. He knows how you run.' },
  ],
  sfx: [
    ...L3_COVER_SHOTS.map(({ t, from }) => ({ t, name: 'enemyShot', at: from })),
    { t: 3.2, name: 'telegraph', at: [924.9, C + 1.4, 2.6] },
    { t: 5.2, name: 'scrubberPurge', volume: 0.7, offset: 0.3 },
    { t: L3_BLACKOUT, name: 'explosion', size: 1.3, at: [921, C + 12, 5] },
    { t: L3_REVEAL + 1.9, name: 'explosion', size: 0.9, at: [930, C + 14, -20] },
    { t: L3_CALL + 1.7, name: 'explosion', size: 0.9, at: [915, C + 14, 20] },
    { t: L3_SLAM - 2.0, name: 'bulkheadSlam', offset: 1.6, at: [930.3, C + 1.7, 0] },
    { t: L3_DROP, name: 'temporalBreach', volume: 0.6 },
  ],
  events: [
    { t: 0, name: 'hook', id: 'lift_hold' },
    { t: 0, name: 'hook', id: 'storm' },
    { t: 0, name: 'steam', strength: 0.8, dur: 0.3 },
    // 1 and 2. The run and the squad.
    { t: 0, name: 'lamp', slot: 1, at: [933.6, C + 2.6, 0.2], color: '#6af0e6', intensity: 34, distance: 11, dur: L3_BLACKOUT },
    { t: 0, name: 'lamp', slot: 0, at: [927.4, C + 3.4, 3.4], color: '#ff6a24', intensity: 80, distance: 14, dur: L3_BLACKOUT, shape: 'alarm' },
    ...lightning(0.15, 0.6),
    ...fireEvents(L3_COVER_SHOTS),
    ...lightning(4.3, 0.7),
    // The lights go, with one last stroke.
    ...lightning(L3_BLACKOUT, 1.1),
    ...[0, 1, 2].map((slot) => ({ t: L3_BLACKOUT + 0.05, name: 'lamp', slot, at: [921, C + 6, 0], color: '#000000', intensity: 0, distance: 1, dur: L3_REVEAL - L3_BLACKOUT - 0.05 })),
    // 3. Garrick: white light behind him, then a warm key as he comes out of the steam.
    { t: L3_REVEAL, name: 'steam', strength: 1.5, dur: 0.2 },
    { t: L3_REVEAL, name: 'lamp', slot: 1, at: [924.0, C + 2.7, -16.4], color: '#cfe4ff', intensity: 190, distance: 18, dur: L3_FACE_OFF - L3_REVEAL },
    { t: L3_REVEAL, name: 'lamp', slot: 2, at: [921.6, C + 2.4, -8.2], color: '#6fb4ff', intensity: 34, distance: 10, dur: L3_FACE_OFF - L3_REVEAL },
    { t: L3_REVEAL + 0.6, name: 'shake', trauma: 0.4 },
    { t: L3_REVEAL + 1.3, name: 'shake', trauma: 0.42 },
    ...lightning(L3_REVEAL + 1.9, 1),
    { t: L3_REVEAL + 1.9, name: 'flash', color: '#ffe2b0', strength: 0.4, dur: 1.0, bloom: 1.5, vignette: 0.6 },
    { t: L3_REVEAL + 1.9, name: 'lamp', slot: 0, at: [926.6, C + 2.0, -6.6], color: '#ffd2a0', intensity: 40, distance: 9, dur: L3_FACE_OFF - L3_REVEAL - 1.9 },
    { t: L3_REVEAL + 2.4, name: 'steam', strength: 0.7, dur: 1.2 },
    // 4 and 5. The two of them.
    { t: L3_FACE_OFF, name: 'lamp', slot: 0, at: [927.2, C + 2.9, -5.2], color: '#ffd2a0', intensity: 52, distance: 11, dur: L3_CALL - L3_FACE_OFF },
    { t: L3_FACE_OFF, name: 'lamp', slot: 1, at: [926.8, C + 2.8, 1.6], color: '#ff7a3a', intensity: 40, distance: 10, dur: L3_CALL - L3_FACE_OFF, shape: 'alarm' },
    { t: L3_FACE_OFF, name: 'lamp', slot: 2, at: [922.2, C + 3.6, -7.4], color: '#8fc4ff', intensity: 80, distance: 13, dur: L3_CAR - L3_FACE_OFF },
    ...lightning(12.1, 0.6),
    // 6. The close up.
    { t: L3_CALL, name: 'lamp', slot: 0, at: [927.0, C + 2.5, -5.4], color: '#ffd8ac', intensity: 34, distance: 8, dur: L3_CAR - L3_CALL },
    { t: L3_CALL, name: 'lamp', slot: 1, at: [922.4, C + 2.7, -2.4], color: '#7fc0ff', intensity: 60, distance: 9, dur: L3_CAR - L3_CALL },
    ...lightning(L3_CALL + 1.7, 0.8),
    // 7. The door.
    { t: L3_CAR, name: 'steam', strength: 0.9, dur: 0.1 },
    { t: L3_CAR, name: 'lamp', slot: 1, at: [933.8, C + 2.7, 0.1], color: '#6af0e6', intensity: 26, distance: 8, dur: L3_DROP - L3_CAR },
    { t: L3_CAR, name: 'lamp', slot: 0, at: [929.2, C + 2.9, -1.4], color: '#ffd2a0', intensity: 40, distance: 9, dur: L3_SLAM - L3_CAR + 0.2 },
    { t: L3_CAR, name: 'lamp', slot: 2, at: [923.6, C + 3.2, 0], color: '#cfe4ff', intensity: 110, distance: 14, dur: L3_SLAM - L3_CAR + 0.2 },
    { t: L3_SLAM - 0.16, name: 'hook', id: 'lift_slam' },
    { t: L3_SLAM + 0.1, name: 'shake', trauma: 1.15 },
    { t: L3_SLAM + 0.1, name: 'flash', color: '#ffb066', strength: 0.32, dur: 0.5, bloom: 0.9, vignette: 0.5 },
    { t: L3_SLAM + 0.1, name: 'sparks', at: [930.65, C + 0.12, -0.8], normal: [1, 0.8, 0.2], count: 18, scale: 1.6, dust: 4 },
    { t: L3_SLAM + 0.1, name: 'sparks', at: [930.65, C + 0.12, 0.8], normal: [1, 0.8, -0.2], count: 18, scale: 1.6, dust: 4 },
    { t: L3_SLAM + 0.9, name: 'shake', trauma: 0.5 },
    // 8 and 9. The drop.
    { t: L3_DROP, name: 'hook', id: 'lift_drop' },
    { t: L3_DROP, name: 'shake', trauma: 1.0 },
    { t: L3_DROP, name: 'steam', strength: 1.1, dur: 0.1 },
    { t: L3_DROP, name: 'lamp', slot: 1, at: [CROWN_SHAFT.x + 1.6, 40, 1.6], to: [CROWN_SHAFT.x + 1.6, 6, 1.6], ease: 'in', color: '#6af0e6', intensity: 130, distance: 20, dur: L3_UNDER - L3_DROP },
    { t: L3_DROP, name: 'lamp', slot: 0, at: [CROWN_SHAFT.x - 1, 38, -1], color: '#ffb066', intensity: 100, distance: 20, dur: L3_UNDER - L3_DROP },
    ...railSparks(CROWN_SHAFT, L3_DROP, L3_UNDER - L3_DROP, 35, 2, 12),
    { t: L3_UNDER, name: 'hook', id: 'lift_under' },
    { t: L3_UNDER, name: 'lamp', slot: 1, at: [CROWN_SHAFT.x, 30, 0], to: [CROWN_SHAFT.x, 3.4, 0], ease: 'in', color: '#ff8a3a', intensity: 150, distance: 22, dur: L3_END - L3_UNDER },
    { t: L3_UNDER, name: 'lamp', slot: 0, at: [CROWN_SHAFT.x + 1, 8, 1], color: '#5cb8f0', intensity: 90, distance: 18, dur: L3_END - L3_UNDER },
    ...railSparks(CROWN_SHAFT, L3_UNDER, L3_END - L3_UNDER, 34, 4, 12),
    { t: 26.2, name: 'shake', trauma: 0.9 },
    { t: 26.8, name: 'flash', color: '#ff9a4a', strength: 0.5, dur: 0.6, bloom: 1.1 },
  ],
  titles: [
    { t: L3_REVEAL + 2.0, dur: 2.0, style: 'name', title: 'COL. ROSS GARRICK', place: 'ASF 4TH CONTAINMENT COMPANY' },
    { t: 25.3, dur: 1.9, style: 'sting', title: 'OLD HARBOUR', place: 'NEXT SHIFT' },
  ],
  // The storm coming in through the broken skylights, the locks blowing off, and the foot of the well.
  steam: [
    { x: 922.6, y: C + 3.2, z: -12.9, dir: [0.35, -0.6, 1], length: 4.2, size: 0.6, spread: 0.5, rate: 0.9, opacity: 0.3, color: '#cfe0ee' },
    { x: 925.6, y: C + 3.2, z: -12.9, dir: [-0.3, -0.6, 1], length: 4.2, size: 0.6, spread: 0.5, rate: 1.0, opacity: 0.3, color: '#cfe0ee' },
    { x: 924.0, y: C + 0.15, z: -14.4, dir: [0.05, 0.05, 1], length: 5.4, size: 0.8, spread: 1.4, rate: 0.45, opacity: 0.24, color: '#a9c4dc' },
    { x: 927.8, y: C + 6.4, z: -9.0, dir: [-0.7, -0.7, 0.6], length: 7.5, size: 0.7, spread: 2.6, rate: 0.8, opacity: 0.12, color: '#b8d0e4' },
    { x: 928.6, y: C + 6.8, z: 6.0, dir: [-0.7, -0.8, -0.4], length: 7.5, size: 0.7, spread: 2.6, rate: 0.9, opacity: 0.12, color: '#b8d0e4' },
    { x: 930.8, y: C + 3.1, z: -1.8, dir: [1, -0.5, 0.4], length: 2.4, size: 0.32, spread: 0.3, rate: 1.1, opacity: 0.22, color: '#dfe8ea' },
    ...[[-1.7, -1.7], [1.7, -1.7], [1.7, 1.7]].map(([dx, dz]) => ({ x: CROWN_SHAFT.x + dx, y: 0.2, z: dz, dir: [dx * 0.25, 0.55, dz * 0.25], length: 3.4, size: 0.8, spread: 0.8, rate: 0.6, opacity: 0.18, color: '#a9c4dc' })),
  ],
};

// ---------------------------------------------------------------------------------------------
// 7. LEVEL 5 OUTRO, MARSH. About 37 s.
// The east end of the core (local x 128 to 140, floor y 0) and the elevator behind the door at local x 140.3.
// The grid dies, and the light of the elevator is all that is left. Private Teo Marsh is down against the east
// wall, north of the door. Holt gives him his rifle back and turns his back on it. Garrick stops at his man.
// ---------------------------------------------------------------------------------------------
const core = (x, y, z) => [L5_X + x, y, z];
const L5_DARK = 2.9;
const L5_FOUND = 3.6;
const L5_STRIPS = 4.7;
const L5_NAMED = 7.0;
const L5_FACE = 10.6;
const L5_KNEEL = 15.2;
const L5_BACK = 17.2;
const L5_NOTICE = 20.0;
const L5_GARRICK = 23.7;
const L5_CLOSE = 26.5;
const L5_CAR = 29.9;
const L5_SLAM = 31.4;
const L5_LAST = 33.6;
const L5_END = 37.2;
const MARSH_MARK = core(139.45, 0, -4.3);
const HOLT_MARK = core(137.55, 0, -2.75);
const GARRICK_STOP = core(134.2, 0, -0.1);

/** One pooled light through the whole scene: [from t, lamp or null for dark], each held until the next. */
const lampTrack = (slot, end, steps) =>
  steps.map(([t, lamp], i) => ({ t, name: 'lamp', slot, dur: (steps[i + 1]?.[0] ?? end) - t, ...(lamp ?? { at: core(134, 5, 0), color: '#000000', intensity: 0, distance: 1 }) }));
const LIFT_LAMP = { at: core(141.9, 2.9, 0.1), color: '#ffc98e', intensity: 62, distance: 13 };
const STRIP_LAMP = { at: core(138.3, 2.9, -6.6), color: '#ff3418', intensity: 34, distance: 11 };

const L5_OUTRO = {
  id: 'l5_outro',
  handoff: 'fade',
  music: 'rimClimax', // still running from the escape, until the grid goes
  fadeOut: 0.6,
  shots: [
    // 1. On the deck behind the last barrier: Holt runs past the lens at the one bright door in the room.
    {
      dur: L5_FOUND,
      cam: {
        pos: [core(130.9, 0.34, 1.75), core(131.3, 0.42, 1.6)],
        look: [core(140.2, 1.5, -0.3), core(140.2, 1.35, -0.5)],
        fov: [54, 38],
        roll: [0.09, -0.02],
        ease: 'out',
        sway: 0.02,
      },
    },
    // 2. Black. Holt's torch comes along the wall and finds a visor, and a gun coming up.
    {
      dur: L5_NAMED - L5_FOUND,
      cam: {
        pos: [core(137.15, 0.3, -5.35), core(137.35, 0.36, -5.2)],
        look: [core(139.4, 0.72, -4.2), core(139.4, 0.76, -4.2)],
        fov: [40, 31],
        roll: [-0.06, 0],
        sway: 0.02,
      },
    },
    // 3. Down the wall past Marsh: Holt over him, Okafor coming out against the light. The hand goes to the seal.
    {
      dur: L5_FACE - L5_NAMED,
      cam: {
        pos: [core(138.55, 0.66, -6.35), core(138.45, 0.74, -6.15)],
        look: [core(138.45, 1.12, -2.8), core(138.5, 1.0, -2.8)],
        fov: [50, 44],
        roll: [0.03, -0.01],
        sway: 0.012,
      },
    },
    // 4. The mask is off. He is twenty.
    {
      dur: L5_KNEEL - L5_FACE,
      cam: {
        pos: [core(138.05, 0.98, -3.65), core(138.35, 0.94, -3.75)],
        look: [core(139.35, 0.84, -4.28), core(139.35, 0.86, -4.28)],
        fov: [36, 26],
        roll: [-0.03, 0.01],
        sway: 0.006,
      },
    },
    // 5. Nobody speaks. Holt puts the rifle back under the boy's hand.
    {
      dur: L5_BACK - L5_KNEEL,
      cam: {
        pos: [core(137.5, 0.62, -5.75), core(137.75, 0.6, -5.65)],
        look: [core(139.0, 0.76, -3.9), core(139.0, 0.88, -3.9)],
        fov: [41, 37],
        sway: 0.008,
      },
    },
    // 6. Over the rifle: Holt's back, going away into the light.
    {
      dur: L5_NOTICE - L5_BACK,
      cam: {
        pos: [core(139.25, 0.78, -5.55), core(139.2, 0.82, -5.45)],
        look: [core(138.75, 0.98, -2.6), core(138.85, 0.96, -2.4)],
        fov: [48, 42],
        roll: [-0.02, 0.02],
        sway: 0.01,
      },
    },
    // 7. The whole dark end of the core. Two men in a doorway, one on the floor, and the voice of the Arc.
    {
      dur: L5_GARRICK - L5_NOTICE,
      cam: {
        pos: [core(130.4, 3.4, -7.4), core(130.0, 3.0, -6.6)],
        look: [core(139.6, 1.0, -1.7), core(139.8, 1.1, -1.5)],
        fov: [44, 48],
        roll: [0.03, 0],
        sway: 0.014,
      },
    },
    // 8. From the back of the car, between the two of them: torches, and Garrick walking out of the dark.
    {
      dur: L5_CLOSE - L5_GARRICK,
      cam: {
        pos: [core(145.2, 1.62, 0.2), core(144.7, 1.6, 0.18)],
        look: [core(134, 1.4, -0.1), core(134, 1.42, -0.1)],
        fov: [34, 24],
        roll: [0.02, -0.01],
        sway: 0.012,
      },
    },
    // 9. Close and a little below him. He has stopped.
    {
      dur: L5_CAR - L5_CLOSE,
      cam: {
        pos: [core(136.35, 1.42, 0.95), core(136.0, 1.46, 0.8)],
        look: [core(134.15, 1.62, -0.1), core(134.15, 1.68, -0.1)],
        fov: [36, 28],
        roll: [0.03, 0],
        sway: 0.007,
      },
    },
    // 10. In the car. The last thing they see is the Colonel turning away, to his man.
    {
      dur: L5_LAST - L5_CAR,
      cam: {
        pos: [core(145.3, 1.34, -0.5), core(144.9, 1.42, -0.35)],
        look: [core(139.4, 1.4, -0.2), core(140.4, 1.35, 0.1)],
        fov: [54, 44],
        roll: [-0.05, 0.02],
        sway: 0.02,
      },
    },
    // 11. The door is shut. Garrick is on one knee with Marsh, and the strips go out over them.
    {
      dur: L5_END - L5_LAST,
      cam: {
        pos: [core(136.4, 0.9, -6.1), core(134.5, 1.8, -7.3)], // north of the last barrier, which would hide them
        look: [core(139.2, 0.9, -3.4), core(139.4, 1.4, -2.2)],
        fov: [38, 50],
        roll: [0, 0.02],
        ease: 'inOut',
        sway: 0.01,
      },
    },
  ],
  actors: [
    { id: 'holt', variant: 'holt', at: core(129.0, 0, -0.15), yaw: HALF_PI, clip: 'Run' },
    { id: 'okafor', variant: 'okafor', at: core(140.9, 0, 0.75), yaw: -HALF_PI, clip: 'Idle_Gun_Pointing' },
    { id: 'marsh', variant: 'recovery', at: MARSH_MARK, yaw: -HALF_PI, pose: 'slumped' },
  ],
  cues: [
    { t: 0, type: 'move', id: 'holt', path: [core(136.3, 0, -0.45)], speed: 3.3, clip: 'Run', after: 'Idle_Gun' },
    // The dark: he turns to the sound.
    { t: 3.2, type: 'face', id: 'holt', lookAt: MARSH_MARK },
    { t: L5_FOUND, type: 'spawn', id: 'holt', variant: 'holt', at: core(136.5, 0, -1.6), yaw: 2.3, clip: 'Idle_Gun' },
    { t: 4.35, type: 'pose', id: 'marsh', pose: 'wary', dur: 0.75 },
    { t: L5_NAMED, type: 'spawn', id: 'holt', variant: 'holt', at: HOLT_MARK, yaw: 2.26, clip: 'Idle_Gun' },
    { t: L5_NAMED, type: 'spawn', id: 'okafor', variant: 'okafor', at: core(139.9, 0, 0.3), yaw: -HALF_PI, clip: 'Walk' },
    { t: L5_NAMED, type: 'move', id: 'okafor', path: [core(138.55, 0, -0.35)], speed: 1.3, clip: 'Walk', after: 'Idle_Gun' },
    { t: 8.2, type: 'face', id: 'okafor', lookAt: MARSH_MARK },
    { t: 8.5, type: 'pose', id: 'marsh', pose: 'unmask', dur: 1.1 },
    // The helmet is off on the cut.
    { t: L5_FACE, type: 'spawn', id: 'marsh', variant: 'marsh', at: MARSH_MARK, yaw: -HALF_PI, pose: 'unmask' },
    { t: L5_FACE, type: 'pose', id: 'marsh', pose: 'spent', dur: 1.0 },
    { t: L5_FACE, type: 'despawn', id: 'okafor' },
    { t: L5_KNEEL, type: 'spawn', id: 'holt', variant: 'holt', at: core(138.55, 0, -3.3), yaw: 2.44, pose: 'kneel' },
    // He walks. Behind him the gun stays where it is.
    { t: L5_BACK, type: 'spawn', id: 'holt', variant: 'holt', at: core(138.35, 0, -2.75), yaw: 0, clip: 'Walk' },
    { t: L5_BACK, type: 'move', id: 'holt', path: [core(138.2, 0, -0.5), core(140.4, 0, -0.1)], speed: 1.0, clip: 'Walk', after: 'Idle_Gun' },
    { t: L5_BACK, type: 'spawn', id: 'okafor', variant: 'okafor', at: core(139.0, 0, 0.7), yaw: Math.PI + 0.3, clip: 'Idle_Gun' },
    { t: L5_BACK + 0.2, type: 'pose', id: 'marsh', pose: 'watching', dur: 1.3 },
    // Both into the car.
    { t: L5_NOTICE, type: 'move', id: 'holt', path: [core(142.7, 0, -0.75)], speed: 1.3, clip: 'Walk', after: 'Idle_Gun' },
    { t: L5_NOTICE + 0.7, type: 'move', id: 'okafor', path: [core(139.4, 0, 0.6), core(142.3, 0, 1.0)], speed: 1.5, clip: 'Walk', after: 'Idle_Gun' },
    { t: L5_NOTICE + 1.6, type: 'pose', id: 'marsh', pose: 'spent', dur: 1.2 },
    // Garrick, with two of his troopers holding the light.
    { t: L5_GARRICK, type: 'spawn', id: 'holt', variant: 'holt', at: core(142.7, 0, -0.75), yaw: -HALF_PI, clip: 'Idle_Gun' },
    { t: L5_GARRICK, type: 'spawn', id: 'okafor', variant: 'okafor', at: core(142.3, 0, 1.0), yaw: -HALF_PI, clip: 'Idle_Gun_Pointing' },
    { t: L5_GARRICK, type: 'spawn', id: 'garrick', variant: 'garrick', at: core(130.8, 0, 0), yaw: HALF_PI, clip: 'Walk' },
    { t: L5_GARRICK, type: 'move', id: 'garrick', path: [GARRICK_STOP], speed: 1.35, clip: 'Walk', after: 'Idle_Gun' },
    { t: L5_GARRICK, type: 'spawn', id: 'g1', variant: 'recovery', at: core(131.2, 0, -1.7), yaw: HALF_PI, clip: 'Idle_Gun_Pointing' },
    { t: L5_GARRICK, type: 'spawn', id: 'g2', variant: 'recovery', at: core(131.4, 0, 1.8), yaw: HALF_PI, clip: 'Idle_Gun_Pointing' },
    { t: L5_CLOSE - 0.4, type: 'play', id: 'g1', clip: 'Idle_Gun', fade: 0.5 },
    { t: L5_CLOSE - 0.2, type: 'play', id: 'g2', clip: 'Idle_Gun', fade: 0.5 },
    { t: L5_CAR - 0.5, type: 'face', id: 'garrick', lookAt: MARSH_MARK },
    // The door comes down on him walking to Marsh.
    { t: L5_CAR, type: 'spawn', id: 'garrick', variant: 'garrick', at: core(135.9, 0, -0.5), yaw: HALF_PI, clip: 'Walk' },
    { t: L5_CAR, type: 'move', id: 'garrick', path: [core(137.4, 0, -1.7), core(138.2, 0, -2.9)], speed: 1.3, clip: 'Walk', after: 'Idle_Gun' },
    { t: L5_SLAM + 0.7, type: 'face', id: 'holt', lookAt: core(145.0, 0, -0.4) },
    { t: L5_SLAM + 0.5, type: 'play', id: 'okafor', clip: 'Idle_Gun', fade: 0.4 },
    ...['holt', 'okafor', 'g1', 'g2'].map((id) => ({ t: L5_LAST, type: 'despawn', id })),
    { t: L5_LAST, type: 'spawn', id: 'garrick', variant: 'garrick', at: core(138.5, 0, -3.25), yaw: 2.44, pose: 'kneel' },
    { t: L5_LAST, type: 'pose', id: 'marsh', pose: 'spent', dur: 0 },
    { t: L5_LAST, type: 'spawn', id: 'g1', variant: 'recovery', at: core(136.7, 0, 0.9), yaw: 1.2, clip: 'Idle_Gun' },
  ],
  subtitles: [
    { t: 0.4, dur: 2.5, speaker: 'CPL OKAFOR', voice: 'l5_outro_okafor_01', text: "Sarge! Lift's on backup power. Move, move!" },
    { t: 4.5, dur: 2.4, speaker: 'ASF PVT MARSH', voice: 'l5_outro_marsh_01', text: "Sarge. Don't. I'm still armed." },
    { t: 7.1, dur: 3.3, speaker: 'CPL OKAFOR', voice: 'l5_outro_okafor_02', text: 'I know that voice. You taught him to shoot, Sarge.' },
    { t: 10.9, dur: 4.2, speaker: 'ASF PVT MARSH', voice: 'l5_outro_marsh_02', text: "Colonel says bring you in, Sarge. Says it's for your own good." },
    { t: 17.3, dur: 2.7, speaker: 'ASF PVT MARSH', voice: 'l5_outro_marsh_03', text: 'You said never turn your back on a rifle.' },
    { t: 20.1, dur: 3.5, speaker: 'CIVIL NOTICE', voice: 'l5_outro_notice_01', text: 'Total lockdown is in effect. Remain in your block.' },
    { t: 23.8, dur: 2.7, speaker: 'ASF COL GARRICK', voice: 'l5_outro_garrick_01', text: 'You left him breathing, Vaughn. Thank you.' },
    { t: 26.6, dur: 3.3, speaker: 'ASF COL GARRICK', voice: 'l5_outro_garrick_02', text: "I'm still coming. I won't let anyone else do it." },
    { t: 30.0, dur: 4.2, speaker: 'CONTROL', voice: 'l5_outro_wren_01', text: "Trains are dead, tier to tier. Take the Transit Spine, and don't stop." },
  ],
  sfx: [
    { t: L5_DARK, name: 'gridDown', fallback: { name: 'explosion', size: 0.9, at: core(134, 12, 0) } },
    { t: 3.15, name: 'tick' },
    { t: 4.4, name: 'telegraph', at: core(139.1, 0.6, -4.2) },
    { t: L5_STRIPS, name: 'tick' },
    { t: L5_FACE - 0.05, name: 'tick' },
    { t: L5_GARRICK, name: 'scrubberPurge', volume: 0.35, offset: 5.5, at: core(128, 6, 0) },
    { t: L5_SLAM - 2.0, name: 'bulkheadSlam', offset: 1.6, at: core(140.3, 1.7, 0) },
    { t: 36.0, name: 'tick' },
  ],
  events: [
    { t: 0, name: 'hook', id: 'lift_hold' },
    { t: 0, name: 'steam', strength: 0.5, dur: 0.3 },
    { t: 0.5, name: 'shake', trauma: 0.35 },
    // The grid goes: one arc over the door, then nothing.
    { t: L5_DARK, name: 'hook', id: 'lights_out' },
    { t: L5_DARK, name: 'music', state: 'off', fade: 0.12 },
    { t: L5_DARK, name: 'shake', trauma: 0.95 },
    { t: L5_DARK, name: 'flash', color: '#cfe8ff', strength: 0.45, dur: 0.3, bloom: 0.9, vignette: 0.8 },
    { t: L5_DARK, name: 'sparks', at: core(139.2, 3.7, 0.9), normal: [-1, -0.5, -0.2], count: 22, scale: 1.7 },
    { t: L5_DARK + 0.32, name: 'sparks', at: core(139.2, 3.7, 0.7), normal: [-1, -0.7, 0.2], count: 14, scale: 1.4 },
    { t: L5_DARK + 0.4, name: 'steam', strength: 1.0, dur: 0.6 },
    { t: 5.7, name: 'sparks', at: core(139.7, 4.7, -5.6), normal: [-1, -0.6, 0.3], count: 12, scale: 1.2 },
    // The strips come up, red.
    { t: L5_STRIPS, name: 'hook', id: 'emergency' },
    { t: L5_STRIPS, name: 'shake', trauma: 0.3 },
    { t: L5_NAMED, name: 'steam', strength: 0.45, dur: 0.8 },
    // Nothing plays while the two of them talk. The score comes back, low, on the walk away.
    { t: L5_BACK, name: 'music', state: 'rimQuiet' },
    { t: L5_NOTICE, name: 'steam', strength: 0.9, dur: 0.8 },
    { t: 21.6, name: 'sparks', at: core(139.2, 3.7, -0.9), normal: [-1, -0.8, 0], count: 12, scale: 1.4 },
    { t: 21.6, name: 'shake', trauma: 0.3 },
    // The door.
    { t: L5_CAR, name: 'steam', strength: 0.7, dur: 0.2 },
    { t: L5_SLAM - 0.16, name: 'hook', id: 'lift_slam' },
    { t: L5_SLAM + 0.1, name: 'shake', trauma: 1.05 },
    { t: L5_SLAM + 0.1, name: 'flash', color: '#ffb066', strength: 0.3, dur: 0.5, bloom: 0.8, vignette: 0.5 },
    { t: L5_SLAM + 0.1, name: 'sparks', at: core(140.75, 0.12, -0.8), normal: [1, 0.8, 0.2], count: 18, scale: 1.6, dust: 4 },
    { t: L5_SLAM + 0.1, name: 'sparks', at: core(140.75, 0.12, 0.8), normal: [1, 0.8, -0.2], count: 18, scale: 1.6, dust: 4 },
    { t: L5_SLAM + 1.0, name: 'shake', trauma: 0.45 },
    { t: L5_LAST, name: 'music', state: 'off', fade: L5_END - L5_LAST },
    // The last strips go out over the two of them.
    { t: 36.0, name: 'hook', id: 'lights_out' },
    { t: 36.0, name: 'shake', trauma: 0.4 },
    // The elevator, on its own supply: the one light that stays.
    ...lampTrack(0, L5_END, [
      [0, LIFT_LAMP],
      [L5_DARK, null],
      [L5_DARK + 0.35, { ...LIFT_LAMP, intensity: 40 }],
      [L5_NAMED, { ...LIFT_LAMP, at: core(140.2, 2.5, 0.2), intensity: 44 }],
      [L5_FACE, { at: core(138.0, 1.7, -2.3), color: '#ffc98e', intensity: 9, distance: 6 }],
      [L5_BACK, { ...LIFT_LAMP, at: core(140.2, 2.5, 0.2), intensity: 52 }],
      [L5_GARRICK, { at: core(143.6, 3.1, 0.3), color: '#ffc98e', intensity: 13, distance: 8 }],
      [L5_CLOSE, { at: core(137.2, 2.1, -0.9), color: '#ffc98e', intensity: 18, distance: 8 }],
      [L5_CAR, { at: core(143.4, 3.2, 0.2), color: '#ffc98e', intensity: 22, distance: 8 }],
      [L5_LAST, null],
    ]),
    // Red: the alarm, then the emergency strips.
    ...lampTrack(1, L5_END, [
      [0, { at: core(136.6, 4.2, 4.4), color: '#ff4a1c', intensity: 60, distance: 14, shape: 'alarm' }],
      [L5_DARK, null],
      [L5_STRIPS, STRIP_LAMP],
      [L5_NOTICE, { at: core(136.6, 3.4, -4.2), color: '#ff3418', intensity: 60, distance: 15, shape: 'alarm' }],
      [L5_GARRICK, { at: core(133.0, 3.6, -3.4), color: '#ff3418', intensity: 48, distance: 12 }],
      [L5_LAST, { at: core(137.2, 2.7, -5.4), color: '#ff3418', intensity: 34, distance: 11 }],
      [36.0, null],
    ]),
    // Torches: Holt's, then those of Garrick's men behind him.
    ...lampTrack(2, L5_END, [
      [0, { at: core(130.2, 1.5, -0.4), to: core(137.4, 1.5, -0.6), color: '#dfeaff', intensity: 12, distance: 7 }],
      [L5_DARK, null],
      [L5_DARK + 0.6, { at: core(137.6, 1.5, -0.9), to: core(137.7, 1.4, -3.3), ease: 'in', color: '#dfeaff', intensity: 13, distance: 6 }],
      [L5_FOUND + 1.0, { at: core(137.7, 1.4, -3.3), color: '#dfeaff', intensity: 13, distance: 6 }],
      [L5_NAMED, { at: core(138.5, 1.2, -3.8), color: '#dfeaff', intensity: 6, distance: 5 }],
      [L5_FACE, { at: core(137.5, 1.3, -4.9), color: '#dfeaff', intensity: 7, distance: 5 }],
      [L5_KNEEL, { at: core(138.0, 1.1, -5.0), color: '#dfeaff', intensity: 6, distance: 5 }],
      [L5_BACK, null],
      [L5_GARRICK, { at: core(130.6, 1.7, 0.3), color: '#dfeaff', intensity: 70, distance: 13 }],
      [L5_CLOSE, { at: core(132.2, 2.2, -1.3), color: '#dfeaff', intensity: 36, distance: 9 }],
      [L5_CAR, { at: core(133.0, 1.9, 1.2), color: '#dfeaff', intensity: 44, distance: 11 }],
      [L5_LAST, { at: core(136.9, 1.5, -1.2), color: '#dfeaff', intensity: 12, distance: 7 }],
      [36.0, { at: core(136.9, 1.5, -1.2), color: '#dfeaff', intensity: 5, distance: 6 }],
    ]),
    // The vessel until it dies, then whatever edge light a shot needs.
    ...lampTrack(3, L5_END, [
      [0, { at: core(127.4, 2.6, 0), color: '#48e0e8', intensity: 90, distance: 18 }],
      [L5_DARK, null],
      [L5_NAMED, { at: core(138.0, 2.4, -7.4), color: '#ff3418', intensity: 14, distance: 7 }],
      [L5_FACE, { at: core(139.2, 1.7, -5.6), color: '#ff3418', intensity: 6, distance: 4 }],
      [L5_BACK, { at: core(138.6, 1.8, -6.4), color: '#ff3418', intensity: 8, distance: 6 }],
      [L5_NOTICE, null],
      [L5_CLOSE, { at: core(134.8, 2.6, 2.6), color: '#ff3418', intensity: 14, distance: 7 }],
      [L5_CAR, null],
    ]),
  ],
  titles: [
    { t: 11.3, dur: 2.6, style: 'name', title: 'PVT. TEO MARSH', place: 'ASF 4TH CONTAINMENT COMPANY' },
    { t: 34.7, dur: 2.2, style: 'sting', title: 'THE TRANSIT SPINE', place: 'NEXT SHIFT' },
  ],
  // The door frame venting, a dead pipe over Marsh, and the haze on the deck.
  steam: [
    { x: L5_X + 139.1, y: 3.4, z: 2.9, dir: [-0.8, -0.6, -0.1], length: 2.8, size: 0.4, spread: 0.4, rate: 0.9, opacity: 0.2, color: '#ffd9b4' },
    { x: L5_X + 139.1, y: 3.4, z: -2.9, dir: [-0.8, -0.6, -0.1], length: 2.6, size: 0.4, spread: 0.4, rate: 1.0, opacity: 0.16, color: '#ffd9b4' },
    { x: L5_X + 139.4, y: 0.2, z: 1.2, dir: [-1, 0.06, 0.1], length: 5.0, size: 0.8, spread: 1.4, rate: 0.4, opacity: 0.16, color: '#ffc49a' },
    { x: L5_X + 133.0, y: 0.2, z: 4.6, dir: [0.3, 0.05, -1], length: 6.0, size: 0.9, spread: 1.6, rate: 0.35, opacity: 0.14, color: '#b08a86' },
    { x: L5_X + 139.6, y: 5.0, z: -7.2, dir: [-0.6, -0.9, 0.3], length: 3.6, size: 0.45, spread: 0.6, rate: 0.7, opacity: 0.14, color: '#c8d0d4' },
    { x: L5_X + 140.9, y: 3.1, z: -1.8, dir: [1, -0.5, 0.4], length: 2.2, size: 0.32, spread: 0.3, rate: 1.1, opacity: 0.18, color: '#ffe6cc' },
  ],
};

export const CUTSCENES = Object.freeze({ intro: INTRO, spotted: SPOTTED, sendoff: SENDOFF, outro: OUTRO, l2_outro: L2_OUTRO, l3_outro: L3_OUTRO, l5_outro: L5_OUTRO, l6_outro: L6_OUTRO, l7_intro: L7_INTRO, l7_outro: L7_OUTRO });
/** Voice line ids a scene plays, for preloading. */
export const sceneVoiceIds = ({ subtitles = [], voices = [] }) =>
  [...subtitles, ...voices].map((line) => line.voice).filter(Boolean);
export const CUTSCENE_IDS = Object.freeze(Object.keys(CUTSCENES));
