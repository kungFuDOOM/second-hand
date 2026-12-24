/**
 * Cutscene data for the in-engine director (director.js).
 *
 * Scene: { id, handoff: 'blend' | 'fade', fadeIn?, fadeOut?, shots[], actors[], cues[], subtitles[], sfx[], events[] }
 * - shots are consecutive: { dur, cam: { pos[], look[], fov[], ease, sway, roll (radians, or a list) } }. Camera curves take
 *   2 or more points spread evenly over the shot (2 = lerp, 3+ = Catmull-Rom). fov is vertical degrees.
 * - points are world [x, y, z], or rel(x, y, z) which is offset from the player position at scene start.
 * - actors spawn at t (default 0): { id, variant: 'asf' | 'voss' | 'salvage' | 'watch' | 'holt', at, yaw, clip }. Soldier yaw faces
 *   (sin yaw, cos yaw), so +X is PI / 2, -X is -PI / 2, +Z is 0, -Z is PI.
 * - cues (scene time t): spawn, despawn, play { clip }, face { yaw | lookAt }, move { path[], speed, clip, after }, dive { dur, height }.
 * - subtitles: { t, dur, speaker, text, voice? }. voices: { t, voice, volume?, overlap? } plays with no text.
 * - music: audio music state set when the scene starts. stageTime(t): scene time to staging set time.
 * - sfx: { t, name: enemyShot | telegraph | tick | deny | bodyHit | explosion | chargeBeep |
 *   cutterBlast | temporalBreach | bulkheadSlam | scrubberPurge, at?, size?, urgent?, offset? }.
 *   events: { t, name: 'shake', trauma }, { t, name: 'stage', id } (stage: true scenes only), or
 *   { t, name: 'hook', id }, which calls the onEvent(id) given to play().
 * - more events, run by sceneFx.js: flash { color, strength, dur, bloom, vignette }, surge, lamp { slot, at,
 *   color, intensity, distance, dur, shape: hold | burst | alarm }, sparks { at, normal, count, scale, dust },
 *   shot { from, to, normal }, steam { strength, dur }. steam[] and fires[] list a scene's jets and fires.
 * - titles: { t, dur, title, place, style? } large title card; style 'sting' is centred and orange.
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

export const CUTSCENES = Object.freeze({ intro: INTRO, spotted: SPOTTED, sendoff: SENDOFF, outro: OUTRO });
/** Voice line ids a scene plays, for preloading. */
export const sceneVoiceIds = ({ subtitles = [], voices = [] }) =>
  [...subtitles, ...voices].map((line) => line.voice).filter(Boolean);
export const CUTSCENE_IDS = Object.freeze(Object.keys(CUTSCENES));
