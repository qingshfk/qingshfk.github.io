import * as THREE from "./vendor/three.module.min.js";
import { capsuleVertexShader, glassFragmentShader } from "./capsule-shaders.js";

// Local units are relative to the CSS pill length. The light uses the same
// profile so the opening in its mask stays aligned with the mesh.
export const capsuleProfile = Object.freeze({ radius: 0.205, halfSegment: 0.285 });

export function capsuleUniforms(side, animation) {
  return {
    uRadius: { value: capsuleProfile.radius },
    uHalfSegment: { value: capsuleProfile.halfSegment },
    uSide: { value: side },
    uPhase: animation.phase,
    uCycle: animation.cycle,
  };
}

export function createCapsuleGeometry() {
  const { radius, halfSegment } = capsuleProfile;
  return new THREE.CapsuleGeometry(radius, 2 * halfSegment, 12, 48);
}

export function createCapsuleBody(geometry, palette, side, animation) {
  const material = new THREE.ShaderMaterial({
    vertexShader: capsuleVertexShader,
    fragmentShader: glassFragmentShader,
    uniforms: {
      ...capsuleUniforms(side, animation),
      uPigment: { value: new THREE.Color(palette.pigment) },
      uEdgeTint: { value: new THREE.Color(palette.edge) },
      uShadow: { value: new THREE.Color(palette.shadow) },
      uReflection: { value: new THREE.Color(palette.reflection) },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  return mesh;
}
