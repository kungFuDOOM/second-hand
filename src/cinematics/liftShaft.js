/**
 * Lift shaft staging set for the level 2 and 3 endings: a tall concrete well with guide rails and marker
 * lights, and the relay car that runs in it. It stands clear of the level, drawn only while a scene asks
 * for it, and uses the level's own batcher and materials, so it adds no shader programs.
 */
import * as THREE from 'three';

const HALF = 3.2; // inside of the well
const CAR_HALF = 2.2;
export const SHAFT_HEIGHT = 46;
export const CAR_HEIGHT = 3.4;
const PLAIN = { castShadow: false };
const GLOW = { castShadow: false, receiveShadow: false };

/** `mats`: { dark, glow, thrust } material keys that differ between the levels. */
export function buildLiftShaft({ newBatcher, root, owned, layer, x, y, mats }) {
  const group = new THREE.Group();
  group.name = 'lift-shaft';
  group.position.set(x, y, 0);
  const car = new THREE.Group();
  group.add(car);

  const build = (parent, draw) => {
    const b = newBatcher();
    draw((mat, x0, y0, z0, x1, y1, z1, opts = PLAIN) =>
      b.addBox(layer, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, opts));
    for (const mesh of b.flush(parent)) {
      mesh.frustumCulled = false; // so boot warmup uploads it wherever the camera is
      owned.push(mesh.geometry);
    }
  };

  build(group, (p) => {
    const W = HALF + 0.5;
    p('nowConcreteDark', -W, -0.5, -W, W, 0, W);
    p('nowConcreteDark', -W, SHAFT_HEIGHT, -W, W, SHAFT_HEIGHT + 0.5, W);
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-W, -HALF] : [HALF, W];
      p('nowConcrete', a, 0, -W, b, SHAFT_HEIGHT, W);
      p('nowConcrete', -HALF, 0, a, HALF, SHAFT_HEIGHT, b);
      // Guide rails the car runs on, and the cable trays beside them.
      p('authoritySteel', s * 2.72 - 0.13, 0, -0.16, s * 2.72 + 0.13, SHAFT_HEIGHT, 0.16);
      p(mats.dark, s * 3.0 - 0.18, 0, -0.42, s * 3.0 + 0.18, SHAFT_HEIGHT, 0.42);
      p(mats.dark, 1.4, 0, s * 3.05 - 0.12, 1.9, SHAFT_HEIGHT, s * 3.05 + 0.12);
    }
    for (let h = 2; h < SHAFT_HEIGHT - 1; h += 4) {
      for (const s of [-1, 1]) {
        p(mats.dark, s * 3.05 - 0.15, h, -HALF, s * 3.05 + 0.15, h + 0.3, HALF);
        p(mats.dark, -HALF, h, s * 3.05 - 0.15, HALF, h + 0.3, s * 3.05 + 0.15);
        p(mats.glow, -1.5, h + 1.9, s * 3.17 - 0.03, 0.9, h + 2.0, s * 3.17 + 0.03, GLOW);
        p('safetyYellow', s * 3.17 - 0.03, h + 0.9, 1.2, s * 3.17 + 0.03, h + 1.3, 2.6);
      }
    }
  });

  build(car, (p) => {
    const C = CAR_HALF;
    p('authoritySteel', -C, 0.3, -C, C, CAR_HEIGHT - 0.25, C, { ...PLAIN, bevel: 0.08 });
    for (const [a, b] of [[0, 0.3], [CAR_HEIGHT - 0.25, CAR_HEIGHT]]) p(mats.dark, -C - 0.08, a, -C - 0.08, C + 0.08, b, C + 0.08);
    for (const s of [-1, 1]) {
      p('tealStatus', -C + 0.3, 1.8, s * (C + 0.01) - 0.03, C - 0.3, 1.9, s * (C + 0.01) + 0.03, GLOW);
      p('tealStatus', s * (C + 0.01) - 0.03, 1.8, 0.6, s * (C + 0.01) + 0.03, 1.9, C - 0.3, GLOW);
      p('safetyYellow', -C + 0.1, 0.36, s * (C + 0.02) - 0.03, C - 0.1, 0.6, s * (C + 0.02) + 0.03);
      // Rollers on the rails.
      for (const h of [0.1, CAR_HEIGHT - 0.5]) p('authoritySteel', s * 2.45 - 0.2, h, -0.4, s * 2.45 + 0.2, h + 0.44, 0.4);
      // Under the floor: frame and drive pads. On the roof: edge lights.
      p(mats.dark, -C, -0.22, s * 1.15 - 0.14, C, 0, s * 1.15 + 0.14);
      p(mats.dark, s * 1.15 - 0.14, -0.22, -C, s * 1.15 + 0.14, 0, C);
      for (const q of [-1, 1]) p(mats.thrust, s * 1.65 - 0.3, -0.16, q * 1.65 - 0.3, s * 1.65 + 0.3, -0.02, q * 1.65 + 0.3, GLOW);
      p('safetyYellow', -C, CAR_HEIGHT, s * (C - 0.14) - 0.12, C, CAR_HEIGHT + 0.03, s * (C - 0.14) + 0.12);
      p('tealStatus', s * 0.86 - 0.05, CAR_HEIGHT + 0.02, -0.9, s * 0.86 + 0.05, CAR_HEIGHT + 0.09, 0.9, GLOW);
      p('tealStatus', -0.9, CAR_HEIGHT + 0.02, s * 0.86 - 0.05, 0.9, CAR_HEIGHT + 0.09, s * 0.86 + 0.05, GLOW);
    }
    p('authoritySteel', -0.7, CAR_HEIGHT, -0.7, 0.7, CAR_HEIGHT + 0.12, 0.7);
  });
  group.visible = false;
  root.add(group);

  let run = null; // { from, to, dur, age }
  return {
    /** Shows the well and runs the car from one height to another, gathering speed all the way. */
    launch({ from, to, dur }) {
      run = { from, to, dur, age: 0 };
      car.position.y = from;
      group.visible = true;
    },
    update(dt) {
      if (!run) return;
      run.age += dt;
      const u = Math.min(1, run.age / run.dur);
      car.position.y = run.from + (run.to - run.from) * u * u;
    },
    stop() {
      run = null;
      group.visible = false;
    },
    setWarmupVisible(visible) {
      group.visible = Boolean(visible) || run !== null;
    },
    get running() {
      return run !== null;
    },
  };
}
