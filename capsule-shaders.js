// Capsule body and light shaders. The light shader evaluates a fixed, small
// set of independently-seeded polar bands in the capsule's local frame.
const capsuleProfile = /* glsl */ `
uniform float uRadius;
uniform float uHalfSegment;
float capsuleDistance(vec2 p) {
  p.y -= clamp(p.y, -uHalfSegment, uHalfSegment);
  return length(p) - uRadius;
}
`;

export const capsuleVertexShader = /* glsl */ `
varying vec3 vLocal;
varying vec3 vLocalNormal;
varying vec2 vClip;
void main() {
  vLocal = position;
  vLocalNormal = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vClip = gl_Position.xy;
}
`;

export const glassFragmentShader = /* glsl */ `
${capsuleProfile}
varying vec3 vLocal;
varying vec3 vLocalNormal;
uniform vec3 uPigment;
uniform vec3 uEdgeTint;
uniform vec3 uShadow;
uniform vec3 uReflection;
uniform float uSide;
uniform float uPhase;
uniform float uCycle;
float band(float x, float center, float core, float feather) {
  return 1.0 - smoothstep(core, feather, abs(x - center));
}
void main() {
  float inset = clamp(-capsuleDistance(vLocal.xy) / uRadius, 0.0, 1.0);
  vec3 normal = normalize(vLocalNormal);
  normal.x *= -uSide;
  float along = vLocal.y / (uHalfSegment + uRadius);

  vec3 pigment = mix(uEdgeTint, uPigment, smoothstep(0.04, 0.74, inset));
  float turningBand = band(normal.x, 0.69 + 0.12 * normal.y, 0.04, 0.32);
  float innerRim = band(inset, 0.13, 0.022, 0.093);
  pigment = mix(pigment, uShadow, max(0.65 * turningBand, 0.76 * innerRim));
  float capBounce = smoothstep(0.44, 0.98, dot(normal, vec3(0.49, -0.59, 0.64)));
  pigment = mix(pigment, uEdgeTint, capBounce * 0.66);

  float keyX = -0.54 + 0.24 * normal.y + 0.028 * sin(uCycle + 2.6 * along);
  float keyWindow = smoothstep(-0.94, -0.64, along) * (1.0 - smoothstep(0.82, 1.0, along));
  float key = band(normal.x, keyX, 0.082, 0.199) * keyWindow;
  float shoulder = band(normal.x, keyX + 0.13, 0.070, 0.32) * keyWindow;
  float fill = band(normal.x, 0.43 + 0.19 * normal.y, 0.023, 0.16)
             * smoothstep(-0.76, -0.22, along) * (1.0 - smoothstep(0.46, 0.97, along));
  float cap = smoothstep(0.84, 0.99, dot(normal, vec3(-0.27, 0.71, 0.65)));
  float gloss = mix(1.0, 0.77, uPhase);
  float reflection = min(0.86, gloss * (0.62 * key + 0.24 * shoulder + 0.37 * fill + 0.49 * cap));
  vec3 color = mix(pigment, uReflection, reflection);
  float rim = 1.0 - smoothstep(0.015, 0.077, inset);
  float rimFacing = 0.5 + 0.5 * clamp(-0.72 * normal.x + 0.52 * normal.y, -1.0, 1.0);
  color = mix(color, mix(uEdgeTint, uReflection, 0.38 + 0.47 * rimFacing), 0.94 * rim);

  // Thickness profile: edge .40, one-third in .71, center .96.
  // Reflection hotspots have an additional local transmission opening.
  float alpha = 0.40 + 0.56 * inset * (2.0 - inset);
  alpha -= gloss * (0.30 * key + 0.05 * shoulder + 0.09 * fill + 0.14 * cap)
         * smoothstep(0.065, 0.25, inset);
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
  #include <premultiplied_alpha_fragment>
}
`;

export const shaftFragmentShader = /* glsl */ `
${capsuleProfile}
varying vec3 vLocal;
varying vec2 vClip;
uniform vec3 uLightColor;
uniform vec3 uEscapeColor;
uniform vec4 uStageFromClip;
uniform vec2 uEdgeFade;
uniform float uSide;
uniform float uTime;
uniform float uCycle;
uniform float uSeed;
uniform float uBandCount;
uniform float uReach;
uniform float uStrength;
uniform vec4 uBands[24];
uniform vec4 uMotion[24];
uniform vec4 uFlow[24];

const float TAU = 6.28318530718;
float hash11(float x) { return fract(sin(x * 127.1) * 43758.5453123); }
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float valueNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0)), f.x), f.y);
}
float angleDistance(float a, float b) {
  return abs(mod(a - b + 0.5 * TAU, TAU) - 0.5 * TAU);
}

void main() {
  // A source behind the pill: discard its entire projected silhouette.
  vec2 p = vec2(-uSide * vLocal.x, vLocal.y);
  float d = capsuleDistance(p);
  if (d <= 0.001 || d >= uReach) discard;

  // Each fan owns its half of the page and fades in both screen dimensions.
  vec2 stage = vClip * uStageFromClip.xy + uStageFromClip.zw;
  float ownSide = smoothstep(0.0, uEdgeFade.x, uSide * stage.x);
  vec2 edgeDistance = 0.5 - abs(stage);
  vec2 frameFade = smoothstep(vec2(0.0), uEdgeFade, edgeDistance);
  float viewFade = ownSide * frameFade.x * frameFade.y;
  if (viewFade < 0.001) discard;

  float angle = atan(p.y, p.x) + 0.5 * TAU;
  float radius = max(d, 0.0);
  float radial = clamp(radius / uReach, 0.0, 1.0);
  float breath = 0.84 + 0.16 * (0.5 + 0.5 * sin(uCycle));
  float fanReach = uReach * breath;
  if (radius >= fanReach) discard;
  float fanFade = 1.0 - smoothstep(fanReach * 0.76, fanReach, radius);
  float air = valueNoise(vec2(angle * 4.8 + uSeed, radial * 8.5 - uTime * 0.014));
  float accumulatedAlpha = 0.0;

  // Each instance receives 24 deterministic profiles at setup: x=clustered
  // base angle, y=angular width, z=reach fraction, w=independent brightness.
  // Motion and flow hold distinct periods/phases for each profile.
  for (int i = 0; i < 24; i++) {
    float fi = float(i);
    if (fi >= uBandCount) break;
    vec4 bandData = uBands[i];
    vec4 motion = uMotion[i];
    vec4 flow = uFlow[i];
    float bandAngle = mod(bandData.x + motion.x * sin(TAU * uTime / motion.y + motion.z), TAU);
    float width = bandData.y + radial * motion.w;
    float deltaAngle = angleDistance(angle, bandAngle);
    float across = exp(-0.5 * pow(deltaAngle / max(width, 0.001), 2.0));

    float reach = fanReach * bandData.z;
    float endFade = 1.0 - smoothstep(reach * 0.74, reach, radius);
    float travel = radial - uTime / flow.x + flow.y;
    float wave = 0.5 + 0.5 * sin(TAU * travel);
    float breakupNoise = valueNoise(vec2(fi * 9.7 + uSeed, radial * 10.0 - uTime * 0.012 + flow.y));
    float density = smoothstep(0.18, 0.83, 0.48 * wave + 0.52 * breakupNoise);
    float denseNear = 0.92 - 0.47 * smoothstep(0.05, reach * 0.88, radius);
    float innerFade = smoothstep(0.012, 0.055, radius);
    float bandAlpha = across * endFade * density * denseNear * innerFade;
    bandAlpha *= bandData.w * uStrength * breath;

    // Union composition caps overlaps without synchronized bright intersections.
    accumulatedAlpha = accumulatedAlpha + bandAlpha * (1.0 - accumulatedAlpha);
  }

  // A soft brighter escape rim immediately outside the occluding silhouette.
  float rim = 0.145 * exp(-radius / 0.024) * smoothstep(0.001, 0.009, d);
  float alpha = min(0.24, (accumulatedAlpha * fanFade + rim) * viewFade);
  if (alpha < 0.001) discard;

  // Slight desaturation with distance lets band tips dissolve into either mode.
  float luma = dot(uLightColor, vec3(0.2126, 0.7152, 0.0722));
  vec3 desaturated = mix(uLightColor, vec3(luma), 0.30 * smoothstep(0.22, 0.96, radial));
  vec3 color = mix(uEscapeColor, desaturated, smoothstep(0.0, 0.17, radial));
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
  #include <premultiplied_alpha_fragment>
}
`;
