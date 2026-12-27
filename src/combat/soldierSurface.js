/**
 * Procedural surface layer for the soldier material (GLSL text only; soldierModel.js patches it in).
 *
 * The baked atlases give each surface a flat roughness and metalness, which is what makes armour read as
 * plastic. This layer recovers the material class of a pixel from the baked roughness and metalness
 * (plate, cloth, leather and straps, bare metal, visor glass) and gives each its own response: satin plate
 * with scuffs and bare metal edges, matt woven cloth, dirt that gathers low down and in crevices, unit
 * markings, and lit optics. Noise runs in rest pose metres, so it sticks to the body and has no UV seams.
 *
 * It adds no textures, passes or draws, and both tiers keep the one program they already had: the Low
 * tier leaves out the fine noise and the bump.
 */
export const SURFACE_VERTEX_PARS = /* glsl */ `
uniform float shRestScale;
varying vec3 vShRest;`;

// Rest pose metres: x toward the soldier's left, y up, z forward.
export const SURFACE_VERTEX = /* glsl */ `
vShRest = vec3(position.x, position.z, -position.y) * shRestScale;`;

export const SURFACE_FRAGMENT_PARS = /* glsl */ `
varying vec3 vShRest;
uniform vec4 shWear; // scuffs, dirt, armored (0, 1, or 2 for accent paint without hazard bars), arm bands (0 or 1)
uniform vec3 shDirt;
uniform vec3 shPlateTint;
uniform vec3 shAccent;
uniform vec3 shOptic;
float shHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float shNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(shHash(i), shHash(i + vec3(1, 0, 0)), f.x), mix(shHash(i + vec3(0, 1, 0)), shHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(shHash(i + vec3(0, 0, 1)), shHash(i + vec3(1, 0, 1)), f.x), mix(shHash(i + vec3(0, 1, 1)), shHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}`;

export const surfaceFragment = (low) => /* glsl */ `
#if defined(USE_ROUGHNESSMAP) && defined(USE_METALNESSMAP)
{
  float sBody = 1.0;
  #ifdef USE_MAP
    sBody = 1.0 - shHasHead * step(0.5, vMapUv.x); // bare heads keep their own skin
  #endif
  float sAo = texelRoughness.r;
  float sMetal = smoothstep(0.5, 0.75, metalnessFactor);
  float sGlass = sMetal * (1.0 - smoothstep(0.12, 0.24, roughnessFactor));
  float sPlate = smoothstep(0.02, 0.055, metalnessFactor) * (1.0 - sMetal);
  float sCloth = smoothstep(0.76, 0.88, roughnessFactor) * (1.0 - sMetal) * (1.0 - sPlate);
  float sHard = (sPlate + sMetal) * (1.0 - sGlass);
  vec3 sP = vShRest;
  float sBroad = shNoise(sP * 11.0);
  float sStreak = shNoise(vec3(sP.x * 42.0, sP.y * 4.5, sP.z * 42.0));

  // Painted plate: the variant tint, then armored troopers go charcoal with amber markings.
  diffuseColor.rgb *= mix(vec3(1.0), shPlateTint, sPlate * sBody);
  float sPaint = smoothstep(0.05, 0.12, diffuseColor.r - diffuseColor.b * 1.6) * sBody * (1.0 - sMetal);
  float sLuma = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
  diffuseColor.rgb = mix(diffuseColor.rgb, shAccent * (0.55 + sLuma * 3.0), sPaint * min(shWear.z, 1.0));
  // Hazard bars along the foot of the chest slab (armored) and a pale unit band round the upper arms.
  float sSlab = step(0.2, sP.z) * step(abs(sP.x), 0.125) * step(1.19, sP.y) * step(sP.y, 1.232);
  float sBar = step(0.5, fract((sP.x + sP.y) * 21.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.018), shAccent, sBar), sSlab * sPlate * shWear.z * step(shWear.z, 1.5) * 0.9);
  float sArm = abs(sP.x);
  float sBand = step(0.452, sArm) * step(sArm, 0.47) + step(0.482, sArm) * step(sArm, 0.488);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.5, 0.52), sBand * sPlate * shWear.w * 0.75);

  // Scuffs and rubbed edges. The baked normal bends away from the mesh normal at bevels and seams.
  float sEdge = smoothstep(0.03, 0.15, 1.0 - dot(normal, nonPerturbedNormal)) * smoothstep(0.35, 0.8, sAo);
  float sScuff = sEdge * smoothstep(0.32, 0.62, sBroad) * 0.75;
  ${
    low
      ? ''
      : `float sPixel = length(fwidth(sP));
  float sNear = 1.0 - smoothstep(0.003, 0.011, sPixel); // fine detail goes before it can shimmer
  float sFine = shNoise(sP * 58.0);
  float sScratch = shNoise(vec3(sP.x * 170.0 + sP.y * 60.0, sP.y * 18.0, sP.z * 170.0));
  sScuff = max(sScuff, smoothstep(0.72, 0.84, sScratch) * smoothstep(0.42, 0.7, sBroad) * sNear * 0.8);`
  }
  sScuff *= shWear.x * sHard * sBody * (1.0 - 0.6 * sMetal);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.28, 0.29), sScuff * 0.62);
  diffuseColor.rgb *= 1.0 - 0.2 * sPlate * sBody * smoothstep(0.52, 0.8, sStreak);

  // Each surface answers light differently.
  roughnessFactor += (sBroad - 0.5) * (0.2 * sHard + 0.06 * sCloth) * sBody - 0.09 * sPlate * sBody;
  metalnessFactor = mix(metalnessFactor, 0.85, sScuff * 0.75);
  roughnessFactor = mix(roughnessFactor, 0.36, sScuff * 0.7);
  roughnessFactor = mix(roughnessFactor, 0.97, sCloth * sBody * 0.7);
  diffuseColor.rgb *= 1.0 - sCloth * sBody * (0.2 - 0.18 * sBroad);

  // Dust on the boots and shins, dirt in the crevices.
  float sLow = 1.0 - smoothstep(0.08, 0.62, sP.y);
  float sGrime = clamp(sLow * (0.25 + sBroad) + (1.0 - sAo) * 0.55 + smoothstep(0.6, 0.85, sBroad) * 0.2, 0.0, 1.0);
  sGrime *= shWear.y * sBody * (1.0 - sGlass);
  diffuseColor.rgb = mix(diffuseColor.rgb, shDirt * (0.6 + 0.8 * sBroad), sGrime);
  roughnessFactor = clamp(mix(roughnessFactor, 0.95, sGrime), 0.045, 1.0);
  metalnessFactor *= 1.0 - 0.7 * sGrime;
  ${
    low
      ? ''
      : `
  // Weave and orange peel: a small bump from the screen space slope of the noise.
  float sWeave = sin(sP.x * 1500.0) * sin(sP.y * 1500.0) * (1.0 - smoothstep(0.0006, 0.0016, sPixel));
  float sHeight = (sFine * 0.0009 * sHard * (1.0 - sMetal * 0.5) + (sFine * 0.0016 + sWeave * 0.00025) * sCloth - sScratch * sScuff * 0.0005) * sNear * sBody;
  vec3 sDx = dFdx(-vViewPosition);
  vec3 sDy = dFdy(-vViewPosition);
  vec3 sR1 = cross(sDy, normal);
  vec3 sR2 = cross(normal, sDx);
  float sDet = dot(sDx, sR1) * faceDirection;
  vec3 sGrad = sign(sDet) * (dFdx(sHeight) * sR1 + dFdy(sHeight) * sR2);
  normal = normalize(max(abs(sDet), 1e-12) * normal - sGrad);`
  }

  // Lit optics: the visor glows from within and brightens toward its rim.
  float sFacing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  totalEmissiveRadiance += shOptic * sGlass * sBody * (0.3 + 0.9 * pow(1.0 - sFacing, 2.0));
}
#endif`;
