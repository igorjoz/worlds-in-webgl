uniform float uTime;
uniform float uPointScale;
uniform float uLight;
uniform vec3 uAim;
attribute vec3 aLife;
varying float vKind;
varying float vGlow;
varying float vSeed;
varying float vPulse;
varying float vBeam;

void main() {
  float seed = aLife.y;
  float turn = uTime * (0.19 + seed * 0.1) + seed * 38.0;
  vec3 swim = vec3(sin(turn) * 1.8, sin(turn * 0.82 + 3.0) * 0.65, cos(turn * 0.65) * 1.2);
  vec3 world = position + swim * mix(0.6, 1.0, aLife.z);
  vec4 eye = viewMatrix * vec4(world, 1.0);
  vec3 fromCamera = world - cameraPosition;
  float distanceToEye = length(fromCamera);
  float fadeIn = smoothstep(1.8, 6.0, distanceToEye);
  vGlow = fadeIn * exp(-distanceToEye * 0.031);
  vSeed = seed;
  vPulse = sin(uTime * (0.7 + seed) + seed * 21.0);
  vKind = aLife.z;
  vBeam = smoothstep(0.945, 0.995, dot(normalize(fromCamera), uAim)) * exp(-distanceToEye * 0.052) * uLight;
  gl_PointSize = clamp(uPointScale * aLife.x / max(1.0, -eye.z), 1.0, 96.0);
  gl_Position = projectionMatrix * eye;
}
