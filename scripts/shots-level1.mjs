// Screenshots of every level 1 space: hall, atrium, mezzanine, second hall, vestibule, arcade court, east gate.
import { mkdirSync } from 'node:fs';
import { openGame } from './levelc-lib.mjs';

const SHOTS = process.env.SHOTS_DIR || '/workspace/second-hand-shots/level1';
mkdirSync(SHOTS, { recursive: true });

// name, timeline, x, y, z, yaw, pitch
const VIEWS = [
  ['h1', 1, -45.3, 0, 0, -1.57, 0.02],
  ['atrium-west', 1, -42.2, 0, 1.2, -1.25, 0.05],
  ['atrium-south', 1, -30.2, 0, 6.8, 0.85, 0.08],
  ['deck', 1, -40.2, 3.2, -8.8, -2.1, -0.12],
  ['stair', 1, -38.4, 0, -0.6, 0.75, 0.12],
  ['h2', 1, -28.2, 0, 0, -1.57, 0.02],
  ['vestibule', 1, -24.6, 0, -1.6, -1.95, 0.0],
  ['court-back', 0, -17.2, 0, 0.6, 1.57, 0.05],
  ['court', 0, -24.6, 0, 3.2, -1.2, 0.05],
  ['gate', 0, 9.0, 0, 0.4, -1.57, 0.05],
];

const g = await openGame({ query: 'test=1&nocutscenes=1' });
for (const [name, ...view] of VIEWS) {
  const info = await g.page.evaluate(([timeline, x, y, z, yaw, pitch]) => {
    const sh = window.__sh;
    sh.setPaused(true);
    sh.setTimeline(timeline);
    sh.teleport(x, y, z, yaw, pitch);
    sh.simulate({}, 0.1, 1 / 30);
    return { calls: sh.getRenderInfo().calls, player: [sh.player.x, sh.player.y, sh.player.z] };
  }, view);
  await g.page.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 150000 });
  console.log(name, JSON.stringify(info));
}
console.log('errors', g.errors.length, g.errors.slice(0, 3).join(' | '));
await g.close();
process.exit(0);
