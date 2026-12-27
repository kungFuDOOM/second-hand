import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const original = THREE.ShaderChunk.shadowmap_pars_fragment;
const { CONTACT, INDOOR, indoorShadowRadius, patchShadowChunk, softShadowsReady } = await import('./softShadows.js');
const { RECOVERY_NOW_LIGHTS, RECOVERY_THEN_LIGHTS } = await import('./recoveryLights.js');

test('the installed three.js still has the text the filter is written for', () => {
  assert.equal(softShadowsReady, true);
  const patched = THREE.ShaderChunk.shadowmap_pars_fragment;
  assert.equal(patched.match(/float shIndoorShadow\(/g).length, 1);
  assert.equal(patched.match(/return shIndoorShadow\(/g).length, 1);
  assert.ok(patched.indexOf('float shIndoorShadow(') < patched.indexOf('return shIndoorShadow('));
  assert.ok(patched.indexOf('vec2 vogelDiskSample(') < patched.indexOf('float shIndoorShadow('), 'its helpers come first');
  assert.equal(patchShadowChunk(patched), patched, 'patching twice changes nothing');
});

test("three's own filter is left whole, behind a radius no other level uses", () => {
  const patched = patchShadowChunk(original);
  const start = original.indexOf('shadowCoord.xyz /= shadowCoord.w;');
  assert.ok(start > 0 && patched.endsWith(original.slice(start)));
  assert.ok(patched.includes('if ( shadowRadius > 64.0 ) return'));
});

test('a chunk from another version is passed through untouched', () => {
  for (const text of ['', 'float getShadow( sampler2D shadowMap ) { return 1.0; }']) assert.equal(patchShadowChunk(text), text);
});

test('every level 5 zone lands in the band of the filter it asks for', () => {
  for (const zone of [...Object.values(RECOVERY_NOW_LIGHTS), ...Object.values(RECOVERY_THEN_LIGHTS)]) {
    const [l, r, t, b] = zone.shadowBounds;
    for (const size of [512, 1024, 2048]) {
      const plain = indoorShadowRadius(r - l, t - b, size, false);
      const contact = indoorShadowRadius(r - l, t - b, size, true);
      assert.ok(plain > INDOOR && plain <= INDOOR + 3 && plain < 164);
      assert.ok(contact >= CONTACT + 4 && contact <= CONTACT + 9);
    }
  }
});
