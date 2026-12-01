import * as THREE from "./vendor/three.module.min.js";
import { capsuleProfile, capsuleUniforms } from "./capsule-body.js";
import { capsuleVertexShader, shaftFragmentShader } from "./capsule-shaders.js";

// Deterministic parameter-driven generator: every shaft gets its own start
// angle, angular width, end radius, peak alpha, drift cycle and flow cycle.
export const shaftSettings = Object.freeze({
  bandCount: 24,
  reach: 0.78,
  strength: 0.82,
  seed: 0.73,
  flowRate: 1.0,
});

function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeBandProfiles(seed, side) {
  const random = makeRandom(Math.floor(seed * 0x7fffffff) ^ (side < 0 ? 0x14ab : 0x6d31));
  const bands = [], motion = [], flow = [];
  const clusterCenters = [0.06, 1.66, 3.19, 4.78].map((center, index) =>
    center + (random() - 0.5) * 0.44 + index * 0.0037 * side);
  for (let i = 0; i < shaftSettings.bandCount; i++) {
    const cluster = Math.floor(i / 6);
    const clusterSlot = i % 6;
    const clusterWidth = 0.09 + random() * 0.14;
    const inCluster = ((clusterSlot + random() * 0.86) / 6 - 0.5) * clusterWidth;
    const angle = clusterCenters[cluster] + inCluster + (random() - 0.5) * 0.055;
    const angularWidth = 0.011 + Math.pow(random(), 1.5) * 0.043;
    const reachFraction = 0.62 + Math.pow(random(), 0.68) * 0.36;
    const brightness = 0.14 + Math.pow(random(), 1.5) * 0.095;
    const widening = 0.027 + random() * 0.078;

    bands.push(new THREE.Vector4(angle, angularWidth, reachFraction, brightness));
    motion.push(new THREE.Vector4(
      0.017 + random() * 0.026, // individual angular drift amplitude
      8.0 + random() * 7.0,      // 8–15 s cycle per band
      random(),                  // individual phase offset
      widening,
    ));
    flow.push(new THREE.Vector4(
      (15.0 + random() * 15.0) * shaftSettings.flowRate, // 15–30 s outward flow
      random(),
      0.70 + random() * 0.22,
      random(),
    ));
  }
  return { bands, motion, flow };
}

export function createShaftGeometry() {
  const { radius, halfSegment } = capsuleProfile;
  const extent = radius + shaftSettings.reach;
  return new THREE.PlaneGeometry(2 * extent, 2 * (halfSegment + extent));
}

export function createCapsuleLight(geometry, palette, side, animation, viewport) {
  const profiles = makeBandProfiles(shaftSettings.seed, side);
  const material = new THREE.ShaderMaterial({
    vertexShader: capsuleVertexShader,
    fragmentShader: shaftFragmentShader,
    uniforms: {
      ...capsuleUniforms(side, animation),
      uTime: animation.time,
      uLightColor: { value: new THREE.Color(palette.light) },
      uEscapeColor: { value: new THREE.Color(palette.escape) },
      uStageFromClip: viewport.stageFromClip,
      uEdgeFade: viewport.edgeFade,
      uBandCount: { value: shaftSettings.bandCount },
      uBands: { value: profiles.bands },
      uMotion: { value: profiles.motion },
      uFlow: { value: profiles.flow },
      uReach: { value: shaftSettings.reach },
      uStrength: { value: shaftSettings.strength },
      uSeed: { value: shaftSettings.seed + side * 0.037 },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.z = -capsuleProfile.radius;
  return mesh;
}
