// Unit C audit: new colliders clear of routes/spawns/cover, decorative props out of the player's way,
// the whole route still walkable, plus draw calls / triangles with and without the dressing.
import { mkdirSync, readFileSync } from 'node:fs';
import { openGame } from './levelc-lib.mjs';

const SHOTS = process.env.SHOTS_DIR || '/workspace/second-hand-shots/fixC';
mkdirSync(SHOTS, { recursive: true });

// Every literal {x, z} point in the encounter sources: spawns, patrols, cover, pickups.
const points = [];
for (const file of ['src/combat/enemies.js', 'src/mission/sealing.js', 'src/world/levelMerrow.js',
  'src/world/sealing/rationCorridor.js', 'src/world/sealing/thenArcade.js', 'src/world/sealing/thenMarket.js']) {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  for (const m of text.matchAll(/\{[^{}\n]*?\bx:\s*(-?[\d.]+),\s*(?:y:\s*[\d.]+,\s*)?z:\s*(-?[\d.]+)/g)) {
    points.push([Number(m[1]), Number(m[2])]);
  }
}

const failures = [];
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failures.push(label);
};

const g = await openGame({ query: 'test=1&nocutscenes=1' });
const { page } = g;

const audit = await page.evaluate((points) => {
  const r = window.__shDressing.report();
  const worlds = [r.collision.then, r.collision.now];
  const isNew = (b) => String(b.id).startsWith('dressing-');
  const tooClose = [];
  for (const b of r.boxes) {
    for (const [x, z] of points) {
      const d = Math.hypot(x - Math.max(b.minX, Math.min(x, b.maxX)), z - Math.max(b.minZ, Math.min(z, b.maxZ)));
      if (d < 1.0) tooClose.push(`${b.id} is ${d.toFixed(2)} m from (${x}, ${z})`);
    }
  }
  // Decorative props: flat, overhead, or within 0.35 m of an existing solid face.
  const loose = r.placed.filter((p) => {
    if (p.solid) return false;
    const floor = p.min[0] > -19.5 && Math.abs(p.min[2]) > 6.2 ? 0.16 : 0;
    if (p.max[1] < floor + 0.22 || p.min[1] > 2.2) return false;
    return !worlds[p.era].boxes.some((b) => !isNew(b) && b.maxY > 0.5 &&
      p.min[0] >= b.minX - 0.36 && p.max[0] <= b.maxX + 0.36 && p.min[2] >= b.minZ - 0.36 && p.max[2] <= b.maxZ + 0.36 ||
      !isNew(b) && b.maxY > 0.5 && (
        (b.minX <= p.min[0] + 0.05 && b.maxX >= p.max[0] - 0.05 && (Math.abs(p.max[2] - b.minZ) < 0.36 && p.min[2] >= b.minZ - 0.36 || Math.abs(p.min[2] - b.maxZ) < 0.36 && p.max[2] <= b.maxZ + 0.36)) ||
        (b.minZ <= p.min[2] + 0.05 && b.maxZ >= p.max[2] - 0.05 && (Math.abs(p.max[0] - b.minX) < 0.36 && p.min[0] >= b.minX - 0.36 || Math.abs(p.min[0] - b.maxX) < 0.36 && p.max[0] <= b.maxX + 0.36))));
  }).map((p) => `${p.era ? 'NOW' : 'THEN'} ${p.prop} x ${p.min[0].toFixed(2)}..${p.max[0].toFixed(2)} y ${p.min[1].toFixed(2)}..${p.max[1].toFixed(2)} z ${p.min[2].toFixed(2)}..${p.max[2].toFixed(2)}`);

  // Route: flood fill the player capsule footprint, shifting allowed, with and without the new boxes.
  const blocked = (world, x, z, withNew) => world.boxes.some((b) => {
    if (!withNew && isNew(b)) return false;
    if (b.maxY <= 0.4 || b.minY >= 1.7) return false;
    const dx = x - Math.max(b.minX, Math.min(x, b.maxX));
    const dz = z - Math.max(b.minZ, Math.min(z, b.maxZ));
    return dx * dx + dz * dz < 0.34 * 0.34;
  });
  const route = [[-64.2, 4], [-57, 0], [-50, 4], [-40, 0], [-38, 4.5], [-36, -10], [-30, -7], [-30, 0], [-23.6, 0], [-22.5, 3.8], [-19.3, 0], [-15.4, 0], [-9.6, -0.2], [1.4, 7.4], [3.6, 7.4], [7.4, 7.4], [15.8, 0.4], [18.7, 0.4], [21.8, 0.4], [-7.8, -0.25]];
  const STEP = 0.2;
  const key = (i, j) => `${i},${j}`;
  const flood = (withNew) => {
    const seen = new Set();
    const queue = [[Math.round(-64.2 / STEP), Math.round(4 / STEP)]];
    seen.add(key(...queue[0]));
    while (queue.length) {
      const [i, j] = queue.pop();
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj, x = a * STEP, z = b * STEP;
        if (x < -74 || x > 26 || z < -25 || z > 18 || seen.has(key(a, b))) continue;
        if (worlds.every((w) => blocked(w, x, z, withNew))) continue;
        seen.add(key(a, b));
        queue.push([a, b]);
      }
    }
    return { cells: seen.size, missed: route.filter(([x, z]) => !seen.has(key(Math.round(x / STEP), Math.round(z / STEP)))) };
  };
  return { tooClose, loose, boxes: r.boxes, before: flood(false), after: flood(true), tris: r.triangles, trisLow: r.trianglesLow };
}, points);

console.log('New colliders:');
for (const b of audit.boxes) {
  console.log(`  ${b.id}  x ${b.minX.toFixed(2)}..${b.maxX.toFixed(2)}  z ${b.minZ.toFixed(2)}..${b.maxZ.toFixed(2)}  h ${b.maxY.toFixed(2)}`);
}
check(audit.tooClose.length === 0, `new boxes >= 1 m from spawns/cover/patrols ${audit.tooClose.join('; ')}`);
check(audit.loose.length === 0, `non-colliding props stay out of the capsule's reach ${audit.loose.join('; ')}`);
check(audit.after.missed.length === 0 && audit.before.missed.length === 0,
  `route waypoints reachable (cells ${audit.before.cells} -> ${audit.after.cells}, missed ${JSON.stringify(audit.after.missed)})`);
console.log(`Dressing triangles placed: High ${audit.tris}, Low ${audit.trisLow}`);

const VIEWS = [
  ['corridor', 1, -60.5, 4.5, -1.35, 0.02], ['street', 1, -7.8, -0.25, -1.52, 0.1], ['wreck', 1, -9.5, 3.0, 0.9, 0.0],
  ['east', 1, 6.0, 2.0, -2.2, 0.12], ['then', 0, -7.8, -0.25, -1.52, 0.08],
];
for (const tier of ['High', 'Low']) {
  for (const [name, timeline, x, z, yaw, pitch] of VIEWS) {
    const draw = await page.evaluate(([tier, timeline, x, z, yaw, pitch]) => {
      const sh = window.__sh;
      sh.setQuality?.(tier);
      sh.setTimeline(timeline);
      sh.teleport(x, 0.2, z, yaw, pitch);
      const out = [];
      for (const on of [false, true]) {
        window.__shDressing.setVisible(on);
        sh.simulate({}, 0.1, 1 / 30);
        out.push(window.__shDressing.report().draw);
      }
      return { quality: sh.getState().quality, base: out[0], with: out[1] };
    }, [tier, timeline, x, z, yaw, pitch]);
    console.log(`${draw.quality} ${name}: calls ${draw.base.calls} -> ${draw.with.calls}, tris ${draw.base.triangles} -> ${draw.with.triangles}`);
    await page.screenshot({ path: `${SHOTS}/${tier}-${name}.png`, timeout: 150000 });
  }
}
check(g.errors.length === 0, `0 console errors ${g.errors.slice(0, 4).join(' | ')}`);
await g.close();
process.exit(failures.length ? 1 : 0);
