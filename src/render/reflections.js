import * as THREE from 'three';

/**
 * Box projected cube probes (unit C): each NOW zone is captured once at boot and applied to the wet
 * floor puddles and dressing metal, so reflections cost one texture lookup per pixel at runtime.
 */
const ZONES = {
  corridor: { pos: [-33, 1.5, 0], min: [-46, 0, -2.2], max: [-20, 3.2, 2.2] },
  west: { pos: [-7, 2.2, 0.8], min: [-18.2, 0, -10.2], max: [3, 14, 9.4] },
  east: { pos: [10, 2.2, 1.0], min: [3, 0, -10.2], max: [17.6, 14, 9.4] },
};

export function zoneOf(x) {
  return x < -19.5 ? 'corridor' : x < 3 ? 'west' : 'east';
}

/** Makes a standard material sample its envMap as if it sat on the walls of the zone box. */
export function boxProject(material, zone) {
  const z = ZONES[zone];
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bpPos = { value: new THREE.Vector3(...z.pos) };
    shader.uniforms.bpMin = { value: new THREE.Vector3(...z.min) };
    shader.uniforms.bpMax = { value: new THREE.Vector3(...z.max) };
    shader.vertexShader = `varying vec3 vBpWorld;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec4 bpWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          bpWp = instanceMatrix * bpWp;
        #endif
        vBpWorld = (modelMatrix * bpWp).xyz;
      }`
    );
    const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
      /(reflectVec = (?:inverseT|t)ransformDirection\w*\( reflectVec, viewMatrix \);)/,
      `$1
      {
        vec3 bpDir = normalize(reflectVec + vec3(1e-6));
        vec3 bpSign = mix(vec3(1.0), vec3(-1.0), lessThan(bpDir, vec3(0.0)));
        vec3 bpSafe = mix(bpDir, bpSign * 1e-4, lessThan(abs(bpDir), vec3(1e-4)));
        vec3 bpT = max((bpMax - vBpWorld) / bpSafe, (bpMin - vBpWorld) / bpSafe);
        reflectVec = vBpWorld + bpDir * max(min(min(bpT.x, bpT.y), bpT.z), 0.0) - bpPos;
      }`
    );
    shader.fragmentShader = `varying vec3 vBpWorld;\nuniform vec3 bpPos, bpMin, bpMax;\n${shader.fragmentShader}`.replace(
      '#include <envmap_physical_pars_fragment>',
      chunk
    );
  };
  material.customProgramCacheKey = () => 'sh-box-probe-v2';
  return material;
}

/** Renders the NOW layer from each zone center; call with NOW lighting applied. */
export function captureProbes({ renderer, scene, hide = [] }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cubeTarget = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const cube = new THREE.CubeCamera(0.1, 60, cubeTarget);
  for (const child of cube.children) child.layers.enable(2);
  const was = hide.map((o) => o.visible);
  for (const o of hide) o.visible = false;
  const probes = {};
  for (const [name, z] of Object.entries(ZONES)) {
    cube.position.set(...z.pos);
    cube.update(renderer, scene);
    probes[name] = pmrem.fromCubemap(cubeTarget.texture).texture;
  }
  hide.forEach((o, i) => (o.visible = was[i]));
  renderer.setRenderTarget(null);
  cubeTarget.dispose();
  pmrem.dispose();
  return probes;
}

/** Irregular wet patch mask. */
export function puddleMask() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  let s = 99;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * 76;
    const r = 18 + rand() * 30;
    const x = size / 2 + Math.cos(a) * d;
    const y = size / 2 + Math.sin(a) * d;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.75)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.4)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}
