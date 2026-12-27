import * as THREE from 'three';

/**
 * Shadow filtering for rooms with a roof (level 5), added to three's PCF chunk at import time, before any
 * program compiles. Every program gets the same text, so this adds no programs; which filter runs is read from
 * the light's `shadow.radius`, a uniform:
 *   up to 64            three's own filter, untouched (levels 1 to 4)
 *   INDOOR + texels     the same five taps, but what lies outside the shadow map is under a roof, so it is dark
 *   CONTACT + texels    as above, and the penumbra grows with the height of whatever throws the shadow: crisp
 *                       where a barrier meets the floor, soft round a pool of light from a lamp well far above
 */
export const INDOOR = 100;
export const CONTACT = 200;

const FILTER = /* glsl */ `
	#ifndef USE_REVERSED_DEPTH_BUFFER

		float shIndoorShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {

			vec3 at = shadowCoord.xyz / shadowCoord.w;
			at.z += shadowBias;
			if ( at.x <= 0.0 || at.x >= 1.0 || at.y <= 0.0 || at.y >= 1.0 || at.z >= 1.0 ) return 1.0 - shadowIntensity;

			vec2 texel = vec2( 1.0 ) / shadowMapSize;
			float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
			float lit = 0.0;

			if ( shadowRadius > 164.0 ) {

				// The map can only be compared against, not read, so ask four times whether something stands
				// higher than 0.4, 1.4, 3.2 and 5.8 m above this point (the light's range is 58 m).
				vec2 wide = ( shadowRadius - 200.0 ) * texel;
				float high = 4.0;
				high -= texture( shadowMap, vec3( at.xy + vogelDiskSample( 0, 4, phi ) * wide, at.z - 0.007 ) );
				high -= texture( shadowMap, vec3( at.xy + vogelDiskSample( 1, 4, phi ) * wide, at.z - 0.024 ) );
				high -= texture( shadowMap, vec3( at.xy + vogelDiskSample( 2, 4, phi ) * wide, at.z - 0.055 ) );
				high -= texture( shadowMap, vec3( at.xy + vogelDiskSample( 3, 4, phi ) * wide, at.z - 0.1 ) );
				vec2 spread = mix( texel * 1.1, wide, smoothstep( 0.0, 3.0, high ) );
				for ( int i = 0; i < 9; i ++ ) {

					lit += texture( shadowMap, vec3( at.xy + vogelDiskSample( i, 9, phi ) * spread, at.z ) );

				}
				lit /= 9.0;

			} else {

				vec2 spread = ( shadowRadius - 100.0 ) * texel;
				for ( int i = 0; i < 5; i ++ ) {

					lit += texture( shadowMap, vec3( at.xy + vogelDiskSample( i, 5, phi ) * spread, at.z ) );

				}
				lit *= 0.2;

			}

			return mix( 1.0, lit, shadowIntensity );

		}

	#endif

`;
const HOOK = /* glsl */ `

			#ifndef USE_REVERSED_DEPTH_BUFFER

				if ( shadowRadius > 64.0 ) return shIndoorShadow( shadowMap, shadowMapSize, shadowIntensity, shadowBias, shadowRadius, shadowCoord );

			#endif
`;

/** The chunk with the filter in it, or unchanged when three's text is not what this was written for. */
export function patchShadowChunk(chunk) {
  if (chunk.includes('shIndoorShadow')) return chunk;
  const head = /float getShadow\( sampler2DShadow shadowMap,[^{]*\{\s*float shadow = 1\.0;/;
  return head.test(chunk) ? chunk.replace(head, (m) => `${FILTER}\t\t${m}${HOOK}`) : chunk;
}
THREE.ShaderChunk.shadowmap_pars_fragment = patchShadowChunk(THREE.ShaderChunk.shadowmap_pars_fragment);
/** False when a three.js update changed the chunk: lighting.js then keeps to three's own filter. */
export const softShadowsReady = THREE.ShaderChunk.shadowmap_pars_fragment.includes('shIndoorShadow');

const PENUMBRA = 0.17; // metres, for something 6 m up or higher

/** `shadow.radius` for a roofed room whose map covers `width` x `height` metres. */
export function indoorShadowRadius(width, height, mapSize, contact) {
  const texel = (width + height) / 2 / Math.max(1, mapSize);
  return contact ? CONTACT + Math.max(4, Math.min(9, PENUMBRA / texel)) : INDOOR + Math.max(1.8, Math.min(3, 0.11 / texel));
}
