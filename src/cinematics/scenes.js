/**
 * Cutscene data for the in-engine director (director.js).
 *
 * Scene: { id, handoff: 'blend' | 'fade', fadeIn?, fadeOut?, shots[], actors[], cues[], subtitles[], sfx[], events[] }
 * - shots are consecutive: { dur, cam: { pos[], look[], fov[], ease, sway, roll } }. Camera curves take
 *   2 or more points spread evenly over the shot (2 = lerp, 3+ = Catmull-Rom). fov is vertical degrees.
 * - points are world [x, y, z], or rel(x, y, z) which is offset from the player position at scene start.
 * - actors spawn at t (default 0): { id, variant: 'asf' | 'salvage', at, yaw, clip }. Soldier yaw faces
 *   (sin yaw, cos yaw), so +X is PI / 2, -X is -PI / 2, +Z is 0, -Z is PI.
 * - cues (scene time t): spawn, despawn, play { clip }, face { yaw | lookAt }, move { path[], speed, clip, after }.
 * - subtitles: { t, dur, speaker, text }. sfx: { t, name: enemyShot | telegraph | tick | deny | bodyHit }.
 *   events: { t, name: 'shake', trauma }.
 * Text is user facing: plain commas and periods only.
 */

const HALF_PI = Math.PI / 2;
const rel = (x, y, z) => ({ p: [x, y, z], rel: 'player' });

// ---------------------------------------------------------------------------------------------
// 1. INTRO: Ration Line 17 raid, plays at the first live frame of a run. About 28.5 s.
// ---------------------------------------------------------------------------------------------
const INTRO = {
  id: 'intro',
  handoff: 'fade',
  fadeIn: 0.7,
  fadeOut: 0.9,
  shots: [
    // 1. Establishing: slow low drift from the bulkhead end back along the corridor.
    {
      dur: 6.0,
      cam: {
        pos: [[-22.0, 1.3, 0.7], [-27.0, 1.45, 0.3], [-32.0, 1.6, 0.2]],
        look: [[-40.0, 1.3, -0.9], [-40.0, 1.35, -0.9]],
        fov: [52, 46],
      },
    },
    // 2. Alarm: push along the queue at eye height.
    {
      dur: 6.0,
      cam: {
        pos: [[-43.6, 1.6, 1.5], [-40.4, 1.6, 1.55], [-37.6, 1.6, 1.4]],
        look: [[-34.0, 1.4, -0.6], [-31.0, 1.5, 0.0]],
        fov: [50, 46],
      },
    },
    // 3. Breach: low and wide, the squad runs in, camera whips round to the queue.
    {
      dur: 6.5,
      cam: {
        pos: [[-33.0, 0.95, -0.2], [-33.6, 1.0, -0.1]],
        look: [[-26.0, 1.3, 0.0], [-27.0, 1.3, 0.0], [-40.0, 1.2, -0.9]],
        fov: [48, 44],
        ease: 'inOut',
      },
    },
    // 4. Stakes: drift in toward the waking soldier, queue turned toward us.
    {
      dur: 6.5,
      cam: {
        pos: [[-41.2, 1.5, 1.3], [-43.6, 1.6, 0.4]],
        look: [[-39.0, 1.4, -0.9], [-40.0, 1.35, -0.9]],
        fov: [48, 42],
      },
    },
    // 5. Wake: settle on the exact eye pose of the player and dip to black.
    {
      dur: 3.5,
      cam: {
        pos: [[-43.6, 1.6, 0.4], [-44.2, 1.64, 0.0]],
        look: [[-39.0, 1.4, 0.0], [-34.0, 1.64, 0.0]],
        fov: [42, 50],
        sway: 0.004,
      },
    },
  ],
  actors: [
    { id: 'q1', variant: 'salvage', at: [-41.6, 0, -1.1], yaw: HALF_PI, clip: 'Idle_Gun' },
    { id: 'q2', variant: 'salvage', at: [-40.4, 0, -1.0], yaw: HALF_PI, clip: 'Idle_Gun' },
    { id: 'q3', variant: 'salvage', at: [-39.2, 0, -1.2], yaw: HALF_PI, clip: 'Idle_Gun' },
    { id: 'q4', variant: 'salvage', at: [-38.0, 0, -1.0], yaw: HALF_PI, clip: 'Idle_Gun' },
  ],
  cues: [
    // Alarm: the queue looks back toward the entrance.
    { t: 6.0, type: 'face', id: 'q1', yaw: -HALF_PI },
    { t: 6.2, type: 'face', id: 'q3', yaw: -HALF_PI },
    { t: 6.4, type: 'face', id: 'q4', yaw: -HALF_PI },
    { t: 8.0, type: 'play', id: 'q2', clip: 'HitRecieve' },
    // Breach: two ASF run in from the bulkhead end, Voss's order lands as they arrive.
    { t: 12.0, type: 'spawn', id: 'a1', variant: 'asf', at: [-23.6, 0, -1.0], yaw: -HALF_PI, clip: 'Idle_Gun' },
    { t: 12.0, type: 'spawn', id: 'a2', variant: 'asf', at: [-22.4, 0, 0.9], yaw: -HALF_PI, clip: 'Idle_Gun' },
    // Commander Voss strides in behind them and stops mid corridor.
    { t: 12.0, type: 'spawn', id: 'voss', variant: 'voss', at: [-22.8, 0, -0.1], yaw: -HALF_PI, clip: 'Idle_Gun' },
    { t: 12.2, type: 'move', id: 'voss', path: [[-33.4, 0, -0.2]], speed: 2.3, clip: 'Walk', after: 'Idle_Gun' },
    { t: 12.4, type: 'move', id: 'a1', path: [[-37.0, 0, -1.4]], speed: 3.4, clip: 'Run', after: 'Idle_Gun_Pointing' },
    { t: 12.6, type: 'move', id: 'a2', path: [[-36.0, 0, 1.2]], speed: 3.4, clip: 'Run', after: 'Idle_Gun_Pointing' },
    { t: 15.2, type: 'play', id: 'a1', clip: 'Run_Shoot' },
    { t: 15.8, type: 'play', id: 'q2', clip: 'Death', fade: 0.1 },
    // Stakes: one of the queue looks straight into the camera as Wren names Holt.
    { t: 18.5, type: 'despawn', id: 'voss' },
    { t: 18.5, type: 'despawn', id: 'a1' },
    { t: 18.5, type: 'despawn', id: 'a2' },
    { t: 19.0, type: 'face', id: 'q3', lookAt: 'camera' },
    { t: 19.0, type: 'play', id: 'q3', clip: 'Idle_Gun_Pointing' },
  ],
  subtitles: [
    // Place and stakes.
    { t: 0.6, dur: 3.8, speaker: 'CONTROL', text: 'Merrow Arc, 2650. Sealed for two hundred thirty nine years.' },
    { t: 4.6, dur: 3.8, speaker: 'CONTROL', text: 'Ration Line 17. Salvage crews eat here, or not at all.' },
    { t: 8.6, dur: 3.4, speaker: 'CONTROL', text: 'Control to all stations. Armed raid on Line 17.' },
    // The commander, by name, and why.
    { t: 12.2, dur: 3.4, speaker: 'ASF CMDR VOSS', text: 'Commander Voss, Sealing Force. Nobody leaves Line 17.' },
    { t: 15.8, dur: 3.4, speaker: 'ASF CMDR VOSS', text: 'The Escapement is on this line. Bring me Holt.' },
    // The player, and what they want.
    { t: 19.4, dur: 3.0, speaker: 'CONTROL', text: 'Holt. Sergeant Vaughn Holt. Wake up.' },
    { t: 22.6, dur: 3.4, speaker: 'CONTROL', text: 'Voss wants your Escapement. It opens the Seal.' },
    { t: 26.2, dur: 2.3, speaker: 'CONTROL', text: 'I am Wren. You wanted out. Move.' },
  ],
  sfx: [
    { t: 5.5, name: 'telegraph', at: [-24.0, 1.4, 0.0] },
    { t: 5.8, name: 'enemyShot', at: [-24.0, 1.4, 0.0] },
    { t: 6.4, name: 'enemyShot', at: [-24.0, 1.4, 0.4] },
    { t: 8.0, name: 'bodyHit' },
    { t: 15.2, name: 'enemyShot', at: [-30.0, 1.4, 0.0] },
    { t: 15.5, name: 'enemyShot', at: [-32.0, 1.4, 0.4] },
    { t: 15.8, name: 'bodyHit' },
  ],
  events: [{ t: 12.8, name: 'shake', trauma: 0.45 }],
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
