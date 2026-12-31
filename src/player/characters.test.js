import test from 'node:test';
import assert from 'node:assert/strict';
import { BRACE, CHARACTERS, characterById } from './characters.js';
import { createPlayer } from './player.js';
import { CollisionWorld } from '../world/collision.js';

test('Holt keeps today\'s speeds, Garrick is slower and does not slide', () => {
  assert.equal(CHARACTERS.holt.walk, 5.4);
  assert.equal(CHARACTERS.holt.sprint, 8.8);
  assert.equal(CHARACTERS.garrick.walk, 4.6);
  assert.equal(CHARACTERS.garrick.sprint, 7.4);
  assert.equal(CHARACTERS.garrick.slide, false);
  assert.equal(CHARACTERS.garrick.sway, 1.6);
  assert.equal(characterById('nobody').id, 'holt');
  assert.equal(BRACE.holdSeconds, 0.35);
});

test('setCharacter and a speed cap change how fast the player walks and sprints', () => {
  const world = new CollisionWorld('t');
  world.addBox(-20, -1, -20, 20, 0, 20);
  const player = createPlayer({ spawn: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 } });
  const step = (cmd, seconds = 0.8) => {
    for (let t = 0; t < seconds; t += 1 / 60) player.tick(1 / 60, cmd, world);
  };
  step({ moveZ: 1 });
  const holtWalk = player.horizSpeed;
  player.setCharacter('garrick');
  step({ moveZ: 1 });
  assert.ok(player.horizSpeed < holtWalk - 0.3, `${player.horizSpeed} vs ${holtWalk}`);
  player.setSpeedCap({ walk: 3, sprint: 3.2, slide: false });
  step({ moveZ: 1, sprint: true });
  assert.ok(player.horizSpeed <= 3.3, String(player.horizSpeed));
  player.setSpeedCap(null);
  player.setCharacter('holt');
});

test('Garrick braces after 0.35 s crouched or aiming, and the first step clears it', () => {
  const world = new CollisionWorld('brace');
  world.addBox(-20, -1, -20, 20, 0, 20);
  const player = createPlayer({ spawn: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 } });
  player.setCharacter('garrick');
  const step = (cmd, seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) player.tick(1 / 60, cmd, world);
  };
  step({ crouch: true }, 0.2);
  assert.equal(player.braceBlend, 0);
  step({ crouch: true }, 0.4);
  assert.ok(player.braceBlend > 0.5, String(player.braceBlend));
  step({ crouch: true, moveZ: 1 }, 0.2);
  assert.ok(player.braceBlend < 0.2, String(player.braceBlend));
  player.setCharacter('holt');
  step({ crouch: true }, 0.5);
  assert.equal(player.braceBlend, 0);
});
