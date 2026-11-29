uniform float uDetail;
uniform vec3 uCreaturePosition;
uniform float uCreatureGlow;
uniform float uSpotStrength;
varying vec3 vWorld;
varying vec3 vNormal;

vec2 hash2(vec2 p) {
  vec3 s = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  s += dot(s, s.yzx + 33.33);
  return fract((s.xx + s.yz) * s.zy);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i).x, hash2(i + vec2(1, 0)).x, u.x),
             mix(hash2(i + vec2(0, 1)).x, hash2(i + 1.0).x, u.x), u.y);
}

float fissures(vec2 p) {
  vec2 cell = floor(p);
  vec2 local = fract(p);
  float first = 8.0;
  float second = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offset = vec2(float(x), float(y));
      vec2 d = offset + 0.18 + 0.64 * hash2(cell + offset) - local;
      float distanceSquared = dot(d, d);
      second = min(second, max(distanceSquared, first));
      first = min(first, distanceSquared);
    }
  }
  return sqrt(second) - sqrt(first);
}

void main() {
  vec3 fromCamera = vWorld - cameraPosition;
  float distanceToEye = length(fromCamera);
  vec3 ray = fromCamera / distanceToEye;
  vec3 normal = faceforward(normalize(vNormal), ray, normalize(vNormal));
  vec2 p = vWorld.xz + vWorld.y * vec2(0.55, -0.27);
  float fold = noise(p * 0.24);
  float grain = noise(p * 1.1);
  float micro = uDetail > 0.0 ? noise(p * (2.7 + uDetail)) : 0.47;
  vec2 warp = vec2(fold, noise(p.yx * 0.19 + 9.2));
  float edge = fissures(p * vec2(0.13, 0.18) + 0.62 * warp + 0.09 * grain);
  float seam = 1.0 - smoothstep(0.004, 0.029 + min(fwidth(edge), 0.105), edge);
  float layers = sin(vWorld.y * 1.85 + fold * 6.5 + vWorld.z * 0.30 + grain * 0.75) * 0.5 + 0.5;

  vec3 toCrack = vec3(-4.0, 22.0, -42.0) - vWorld;
  float crackDistance = length(toCrack);
  float incidence = max(dot(normal, toCrack / max(crackDistance, 0.01)), 0.0);
  float backlight = 1.0 / (1.0 + 0.011 * crackDistance * crackDistance);
  float face = max(dot(normal, -ray), 0.0);
  float rim = pow(1.0 - face, 3.0);
  float relief = (0.5 + 0.41 * grain + 0.25 * micro) * (0.52 + layers * 0.48);
  vec3 color = vec3(0.009, 0.021, 0.038) * (0.64 + fold * 0.58 + 0.23 * relief);
  color += vec3(0.021, 0.27, 0.34) * backlight * (0.22 + 0.54 * incidence + 0.36 * rim) * relief;
  color += vec3(0.055, 0.25, 0.33) * (0.21 * exp(-edge * 14.0) + 0.43 * seam) * (backlight + 0.095);
  color += vec3(0.08, 0.31, 0.43) * rim * (0.045 + 0.5 * backlight);

  float spot = smoothstep(0.945, 0.992, dot(ray, uAim)) * exp(-distanceToEye * 0.05) * uLight * uSpotStrength;
  color += vec3(0.14, 0.40, 0.54) * spot * face * (0.2 + relief + 0.42 * seam);
  vec3 toCreature = uCreaturePosition - vWorld;
  float creatureDistance = length(toCreature);
  float creatureIncidence = max(dot(normal, toCreature / max(creatureDistance, 0.01)), 0.0);
  float spill = exp(-creatureDistance * 0.095) * creatureIncidence * uCreatureGlow;
  color += vec3(0.25, 0.15, 0.68) * spill * relief;

  float visibility = exp(-distanceToEye * 0.021);
  gl_FragColor = vec4(mix(waterColor(ray), color, visibility), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
