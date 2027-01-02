/**
 * What people in a crowd wear, by era. `then`: an autumn town, wool and colour. `now`: ration blocks, issue
 * clothes in the colours of the walls, mended, whatever they own on their backs. The first four entries of
 * `far` colour the figures in the distance to match: coat, trousers, hair, skin.
 */
import { figure } from './people.js';
import { noise } from './face.js';

const SKIN = ['#d0a088', '#8a5636', '#b98262', '#6d4229', '#d8ab93', '#a9714f'];
const HAIR = ['#2a1b14', '#1a1411', '#6a4a30', '#17120f', '#a99f95', '#4a2f20'];
const curls = (deep) => (x, h, f) => deep + deep * 0.6 * noise(x * 80 + 2, h * 70 + f * 60);

/** kind: coat or jacket. n picks skin and hair. */
function person(id, n, { kind, top, legs, under = top, woman = true, skirt = 0.8, old = false, extra = {} }) {
  const skin = SKIN[n % SKIN.length];
  const hair = old ? '#a8a29b' : HAIR[n % HAIR.length];
  const dark = [1, 3, 5].includes(n % SKIN.length);
  const coat = kind === 'coat';
  return {
    id,
    height: woman ? 0.94 : 0.99,
    body: coat ? 'voss' : 'salvage',
    wear: {
      body: under, hands: skin, trousers: legs, boots: '#33261d', top, cuff: top, collar: under,
      ...(coat ? { sleeve: top, skirt: top, edge: top, lapel: top, button: '#6d6250' } : { belt: '#2b231c' }),
      ...extra,
    },
    face: {
      donor: old ? 'voss' : dark ? 'watch' : 'salvage', soft: woman ? 0.95 : 0.15, age: old ? 0.6 : 0, skin,
      lips: dark ? '#7d4438' : '#a5655a', iris: '#4a3423', hair, smooth: woman ? 0.95 : 0.7, relief: 0.4, volume: curls(woman ? 0.017 : 0.008),
    },
    shape: figure(woman ? { skirt } : { skirt, slim: 0.2, waist: 0, hip: 0, bust: 0 }),
    profile: { wear: 0.1, dirt: 0.2 },
    far: { coat: top, legs, hair, skin, long: coat ? skirt : 0 },
  };
}

export const CROWD_LOOKS = {
  then: [
    person('t1', 0, { kind: 'coat', top: '#7a3024', legs: '#3a3a40' }),
    person('t2', 1, { kind: 'coat', top: '#2f4a5c', legs: '#2c2a2a', woman: false, skirt: 0.7 }),
    person('t3', 2, { kind: 'jacket', top: '#8a6a3c', legs: '#3d4450', under: '#6b5a40' }),
    person('t4', 3, { kind: 'coat', top: '#3c4a3a', legs: '#4a3b2f', skirt: 0.95 }),
    person('t5', 4, { kind: 'coat', top: '#6b6258', legs: '#35322f', woman: false, old: true, skirt: 0.8 }),
    person('t6', 5, { kind: 'jacket', top: '#46385a', legs: '#54483a', woman: false, under: '#4c4458' }),
    person('t7', 2, { kind: 'coat', top: '#a98c5c', legs: '#2f3136', skirt: 0.6 }),
    person('t8', 0, { kind: 'jacket', top: '#4d6b70', legs: '#3c3834', under: '#87603f' }),
  ],
  now: [
    person('n1', 3, { kind: 'jacket', top: '#5b625f', legs: '#3b4042', under: '#50565a' }),
    person('n2', 0, { kind: 'coat', top: '#4f5558', legs: '#3a3c3e', skirt: 0.7 }),
    person('n3', 1, { kind: 'jacket', top: '#6e6552', legs: '#45433b', under: '#5a5548', woman: false }),
    person('n4', 4, { kind: 'coat', top: '#5d5a50', legs: '#383734', old: true, skirt: 0.85 }),
    person('n5', 5, { kind: 'jacket', top: '#4a5a62', legs: '#3f4448', under: '#46525a', woman: false }),
    person('n6', 2, { kind: 'coat', top: '#6a5148', legs: '#3d3a3a', skirt: 0.62 }),
    person('n7', 0, { kind: 'jacket', top: '#7a7263', legs: '#4a4a48', under: '#6a675e', woman: false, old: true }),
    person('n8', 1, { kind: 'coat', top: '#465048', legs: '#333533', skirt: 0.9 }),
  ],
};
