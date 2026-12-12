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
 * - subtitles: { t, dur, speaker, text }. sfx: { t, name: enemyShot | telegraph | tick | deny | bodyHit }.
 *   events: { t, name: 'shake', trauma } or { t, name: 'stage', id } (stage: true scenes only).
 * - titles: { t, dur, title, place } large title card.
 * Text is user facing: plain commas and periods only.
 */

import { BASE_Z, POD_X, SPACE_Z } from './introSet.js';

const HALF_PI = Math.PI / 2;
const rel = (x, y, z) => ({ p: [x, y, z], rel: 'player' });

// ---------------------------------------------------------------------------------------------
// 1. INTRO: 2650 from orbit, the Merrow Watch base is raided, Holt wakes from stasis. About 43 s.
// Plays on staging sets far outside the level (introSet.js), then hands back to the wake beat.
// ---------------------------------------------------------------------------------------------
const space = (x, y, z) => [x, y, SPACE_Z + z];
const hall = (x, y, z) => [x, y, BASE_Z + z];
const bay = (x, y, z) => [POD_X + x, y, BASE_Z + z];

const INTRO = {
  id: 'intro',
  stage: true,
  handoff: 'fade',
  fadeIn: 1.2,
  fadeOut: 0.7,
  shots: [
    // 0 to 6: the planet from orbit, slow push in.
    { dur: 6.0, cam: { pos: [space(-16, 7, 66), space(-9, 4, 48)], look: [space(-9, 0, 0), space(-7, 0, 0)], fov: [46, 42], sway: 0 } },
    // 6 to 12: the blast wall goes.
    { dur: 6.0, cam: { pos: [hall(1.2, 2.3, 7), hall(0.8, 2.0, 4)], look: [hall(0, 1.8, -12)], fov: [50, 46] } },
    // 12 to 19: Voss leads the Sealing Force through the fire.
    { dur: 7.0, cam: { pos: [hall(1.5, 0.9, -1.2), hall(1.1, 1.15, -2.2)], look: [hall(0, 1.5, -10), hall(0, 1.5, -7)], fov: [46, 40] } },
    // 19 to 24: the base is overrun.
    { dur: 5.0, cam: { pos: [hall(-5.2, 3.4, 5.5), hall(-4.2, 2.8, 3.6)], look: [hall(0.5, 1, -3)], fov: [54, 50], roll: 0.05, sway: 0.03 } },
    // 24 to 29: the Watch runs in to the pod.
    { dur: 5.0, cam: { pos: [bay(-3.0, 1.9, 3.4), bay(-2.4, 1.7, 2.6)], look: [bay(1.6, 1.2, 0), bay(0, 1.4, -1.5)], fov: [54, 48], sway: 0.02 } },
    // 29 to 35: Holt asleep in the tank.
    { dur: 6.0, cam: { pos: [bay(0.9, 1.5, 2.0), bay(0.25, 1.85, 0.55)], look: [bay(0, 1.4, -1.5), bay(0, 1.82, -1.5)], fov: [46, 40] } },
    // 35 to 39: the tank drains and opens.
    { dur: 4.0, cam: { pos: [bay(-1.1, 1.7, 0.9), bay(-0.7, 1.8, 0.55)], look: [bay(0, 1.55, -1.5)], fov: [46, 44] } },
    // 39 to 43: first person, pulling the lines away.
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
    { t: 19.0, type: 'spawn', id: 'd1', variant: 'watch', at: hall(2.4, 0, 0.8), yaw: Math.PI, clip: 'Idle_Gun_Shoot' },
    { t: 19.0, type: 'spawn', id: 'd2', variant: 'watch', at: hall(-1.2, 0, -0.6), yaw: Math.PI, clip: 'Idle_Gun_Pointing' },
    { t: 19.0, type: 'despawn', id: 'voss' },
    { t: 19.1, type: 'move', id: 'a1', path: [hall(-2.0, 0, -2.6)], speed: 2.6, clip: 'Run_Shoot', after: 'Idle_Gun_Pointing' },
    { t: 19.1, type: 'move', id: 'a2', path: [hall(1.8, 0, -3.4)], speed: 2.6, clip: 'Run_Shoot', after: 'Idle_Gun_Pointing' },
    { t: 19.1, type: 'move', id: 'a3', path: [hall(0.2, 0, -4.2)], speed: 2.4, clip: 'Run_Shoot', after: 'Idle_Gun_Pointing' },
    { t: 20.6, type: 'play', id: 'd2', clip: 'Death', fade: 0.1 },
    { t: 22.4, type: 'play', id: 'd1', clip: 'HitRecieve' },
    // Pod bay: Holt floats, two of the Watch run in.
    { t: 24.0, type: 'despawn', id: 'a1' },
    { t: 24.0, type: 'despawn', id: 'a2' },
    { t: 24.0, type: 'despawn', id: 'a3' },
    { t: 24.0, type: 'despawn', id: 'd1' },
    { t: 24.0, type: 'despawn', id: 'd2' },
    { t: 24.0, type: 'spawn', id: 'holt', variant: 'holt', at: bay(0, 0.42, -1.5), yaw: 0, clip: 'Idle_Neutral' },
    { t: 24.0, type: 'play', id: 'holt', clip: 'Idle_Neutral', fade: 0, timeScale: 0.2 },
    { t: 24.0, type: 'spawn', id: 'w1', variant: 'watch', at: bay(4.2, 0, 1.8), yaw: -HALF_PI },
    { t: 24.0, type: 'spawn', id: 'w2', variant: 'watch', at: bay(4.4, 0, 2.6), yaw: -HALF_PI },
    { t: 24.2, type: 'move', id: 'w1', path: [bay(1.25, 0, -0.5)], speed: 2.8, clip: 'Run', after: 'Idle_Gun' },
    { t: 24.6, type: 'move', id: 'w2', path: [bay(2.0, 0, 1.0), bay(-1.3, 0, -0.3)], speed: 3.0, clip: 'Run', after: 'Idle_Gun' },
    { t: 27.6, type: 'face', id: 'w1', lookAt: bay(0, 0, -1.5) },
    { t: 28.0, type: 'face', id: 'w2', lookAt: bay(0, 0, -1.5) },
    // Holt wakes: drops to the floor of the tank as it drains, then we see through his eyes.
    { t: 36.4, type: 'play', id: 'holt', clip: 'HitRecieve', timeScale: 0.5 },
    { t: 39.0, type: 'despawn', id: 'holt' },
    { t: 39.0, type: 'despawn', id: 'w1' },
    { t: 39.0, type: 'despawn', id: 'w2' },
    { t: 39.0, type: 'spawn', id: 'w1', variant: 'watch', at: bay(0.95, 0, 0.7), yaw: Math.PI + 0.6, clip: 'Idle_Gun' },
    { t: 39.0, type: 'spawn', id: 'w2', variant: 'watch', at: bay(-1.1, 0, 1.3), yaw: Math.PI - 0.6, clip: 'Idle_Gun_Pointing' },
  ],
  subtitles: [
    { t: 1.0, dur: 4.6, speaker: 'CONTROL', text: 'Merrow Arc. Sealed for two hundred thirty nine years.' },
    { t: 7.3, dur: 3.0, speaker: 'MERROW WATCH', text: 'Breach! They blew the blast wall!' },
    { t: 12.2, dur: 3.3, speaker: 'ASF CMDR VOSS', text: 'Commander Voss, Sealing Force. Nobody leaves Line 17.' },
    { t: 15.6, dur: 3.3, speaker: 'ASF CMDR VOSS', text: 'The Escapement is here. Bring me Holt.' },
    { t: 19.3, dur: 2.4, speaker: 'MERROW WATCH', text: 'Two down! We cannot hold them!' },
    { t: 21.9, dur: 3.2, speaker: 'CONTROL', text: 'The base is lost. Get to the pod. Wake Holt.' },
    { t: 26.0, dur: 3.0, speaker: 'MERROW WATCH', text: 'Pod is live. Starting the wake cycle.' },
    { t: 29.3, dur: 2.9, speaker: 'CONTROL', text: 'Holt. Sergeant Vaughn Holt. Wake up.' },
    { t: 32.4, dur: 3.2, speaker: 'CONTROL', text: 'Voss wants your Escapement. It opens the Seal.' },
    { t: 36.0, dur: 2.8, speaker: 'MERROW WATCH', text: 'Draining. Easy, Sergeant. Pull those lines.' },
    { t: 39.4, dur: 3.4, speaker: 'CONTROL', text: 'I am Wren. You wanted out. Move.' },
  ],
  sfx: [
    { t: 6.6, name: 'telegraph' },
    { t: 7.0, name: 'enemyShot' },
    { t: 7.05, name: 'bodyHit' },
    { t: 7.2, name: 'enemyShot' },
    { t: 19.4, name: 'enemyShot' },
    { t: 19.9, name: 'enemyShot' },
    { t: 20.6, name: 'bodyHit' },
    { t: 21.2, name: 'enemyShot' },
    { t: 22.4, name: 'bodyHit' },
    { t: 35.9, name: 'tick' },
    { t: 37.4, name: 'deny' },
  ],
  events: [
    { t: 6.0, name: 'stage', id: 'base' },
    { t: 7.0, name: 'shake', trauma: 1.0 },
    { t: 19.2, name: 'shake', trauma: 0.6 },
    { t: 22.3, name: 'shake', trauma: 0.55 },
    { t: 24.0, name: 'stage', id: 'pod' },
    { t: 27.0, name: 'shake', trauma: 0.35 },
  ],
};

// ---------------------------------------------------------------------------------------------
// 2. MID: the two ASF at the bulkhead end spot the player. About 7 s.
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
        look: [[-25.0, 1.4, -0.2]],
        fov: [50, 40],
      },
    },
    // 2. Telephoto from mid corridor, slow dolly in on the pair.
    {
      dur: 3.6,
      cam: {
        pos: [[-34.2, 1.45, 0.1], [-33.0, 1.45, 0.1]],
        look: [[-24.0, 1.35, 0.0]],
        fov: [30, 26],
        sway: 0.006,
      },
    },
  ],
  actors: [
    { id: 'm1', variant: 'asf', at: [-24.6, 0, -0.9], yaw: 0, clip: 'Idle_Gun' },
    { id: 'm2', variant: 'asf', at: [-23.0, 0, 0.7], yaw: 0, clip: 'Idle_Gun' },
  ],
  cues: [
    { t: 1.0, type: 'face', id: 'm1', yaw: -HALF_PI },
    { t: 1.2, type: 'face', id: 'm2', yaw: -HALF_PI },
    { t: 1.1, type: 'play', id: 'm1', clip: 'Idle_Gun_Pointing' },
    { t: 1.3, type: 'play', id: 'm2', clip: 'Idle_Gun_Pointing' },
    { t: 4.9, type: 'play', id: 'm1', clip: 'Idle_Gun_Shoot' },
    { t: 5.6, type: 'play', id: 'm1', clip: 'Idle_Gun_Pointing' },
  ],
  subtitles: [
    { t: 0.3, dur: 2.2, speaker: 'ASF PIKE', text: 'Okafor. Movement, down the line.' },
    { t: 2.7, dur: 2.1, speaker: 'ASF OKAFOR', text: 'Wrist band. That is Holt.' },
    { t: 4.9, dur: 2.0, speaker: 'ASF OKAFOR', text: 'Voss wants the arm. Open fire.' },
  ],
  sfx: [{ t: 1.2, name: 'telegraph', at: [-24.0, 1.4, 0.0] }],
};

// ---------------------------------------------------------------------------------------------
// 3. OUTRO: first shift complete, scrubber halls entrance reached. About 16 s.
// World space around the scrubber vestibule (x 18.5 to 25.7, z -3.4 to 4.2) and the market behind it.
// ---------------------------------------------------------------------------------------------
const OUTRO = {
  id: 'outro',
  handoff: 'blend',
  shots: [
    // 1. Looking back out of the gate at the market the ASF are leaving.
    {
      dur: 5.0,
      cam: {
        pos: [[21.4, 1.5, 1.6], [22.4, 1.6, 1.0]],
        look: [[8.0, 1.3, 0.2]],
        fov: [50, 44],
      },
    },
    // 2. Slow arc around the vestibule.
    {
      dur: 5.0,
      cam: {
        pos: [[21.4, 1.55, 2.7], [23.4, 1.5, 0.6], [21.6, 1.5, -1.9]],
        look: [[20.4, 1.4, 0.4]],
        fov: [50, 46],
      },
    },
    // 3. Pull back and up to a wide of the hall.
    {
      dur: 6.0,
      cam: {
        pos: [[22.8, 1.6, 0.4], [19.6, 3.5, 0.5]],
        look: [[25.4, 1.6, 0.4]],
        fov: [56, 64],
      },
    },
  ],
  actors: [
    { id: 'o1', variant: 'asf', at: [10.2, 0, -0.6], yaw: -HALF_PI, clip: 'Walk' },
    { id: 'o2', variant: 'asf', at: [11.8, 0, 1.0], yaw: -HALF_PI, clip: 'Walk' },
  ],
  cues: [
    { t: 0.0, type: 'move', id: 'o1', path: [[2.0, 0, -0.6]], speed: 1.5, clip: 'Walk' },
    { t: 0.0, type: 'move', id: 'o2', path: [[3.6, 0, 1.0]], speed: 1.5, clip: 'Walk' },
    { t: 5.0, type: 'despawn', id: 'o1' },
    { t: 5.0, type: 'despawn', id: 'o2' },
  ],
  subtitles: [
    { t: 0.4, dur: 3.8, speaker: 'CONTROL', text: 'Holt, you are through. Scrubber halls, behind that wall.' },
    { t: 4.4, dur: 3.6, speaker: 'CONTROL', text: 'The ASF are pulling out. They never pull out.' },
    { t: 8.2, dur: 3.6, speaker: 'CONTROL', text: 'Your Escapement ticked twice. Someone shifted with you.' },
    { t: 12.0, dur: 3.8, speaker: 'ASF CMDR VOSS', text: 'Run, Holt. The second hand always catches up.' },
  ],
  sfx: [
    { t: 8.4, name: 'tick' },
    { t: 9.1, name: 'tick' },
  ],
};

export const CUTSCENES = Object.freeze({ intro: INTRO, spotted: SPOTTED, outro: OUTRO });
export const CUTSCENE_IDS = Object.freeze(Object.keys(CUTSCENES));
