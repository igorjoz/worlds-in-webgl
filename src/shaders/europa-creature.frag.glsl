uniform float uTime;
uniform float uRibbon;
uniform float uLight;
uniform float uPulse;
uniform vec3 uAim;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;

float band(float x, float power) {
  return pow(0.5 + 0.5 * cos(x), power);
}

void main() {
  vec3 ray = vWorld - cameraPosition;
  float distanceToEye = length(ray);
  ray /= max(0.01, distanceToEye);
  float attenuation = exp(-distanceToEye * 0.022);
  float spot = smoothstep(0.94, 0.993, dot(ray, uAim)) * uLight * exp(-distanceToEye * 0.039);
  float t = vUv.x;
  float across = vUv.y;
  float flow = mix(0.50 * t, 0.47 + 0.53 * t, uRibbon);
  float passage = 1.0 - smoothstep(0.018, 0.225, abs(flow - uPulse));
  float current = 0.56 + 0.23 * sin(t * 13.0 - uTime * 1.48);
  vec3 electric = mix(vec3(0.14, 0.70, 0.98), vec3(0.64, 0.33, 0.96),
    smoothstep(0.03, 0.78, t) * 0.85);
  float acrossShaft = vWorld.x + 5.0 - (22.0 - vWorld.y) * 0.375;
  float shafts = exp(-acrossShaft * acrossShaft * 0.13 - abs(vWorld.z + 45.0) * 0.065);

  vec3 color;
  float alpha;
  if (uRibbon > 0.5) {
    float fold = sin(t * 26.0 - uTime * 1.65) * 0.11;
    float width = 1.0 - smoothstep(0.23, 0.50, abs(across - 0.5));
    float center = exp(-abs(across - 0.5 + fold) * 16.0);
    float edges = exp(-abs(across - 0.215) * 35.0) + exp(-abs(across - 0.785) * 35.0);
    float striae = band(t * 151.0 + across * 4.0, 6.0);
    float filament = center * (0.47 + 0.33 * striae) + edges * 0.53;
    float wave = current * 0.88 + passage * 2.3;
    color = electric * (0.12 + wave * filament + 0.3 * passage) + vec3(0.21, 0.52, 0.84) * spot;
    alpha = (0.31 + 0.53 * filament + 0.27 * passage) * width;
    alpha *= smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.87, 1.0, t));
  } else {
    float rim = pow(1.0 - abs(dot(normalize(vNormal), -ray)), 2.8);
    float ribs = band(across * 75.398 + t * 5.0 + 0.4 * sin(t * 21.0), 8.0);
    float capillaries = band(across * 150.796 - t * 19.0 + sin(t * 28.0), 12.0);
    float crossVeins = band(t * 114.0 + sin(across * 31.416) * 0.8, 12.0);
    float knot = exp(-27.0 * (t - 0.34) * (t - 0.34)) * (1.0 - rim);
    float pulse = 0.32 + current * 0.68 + passage * 1.68;
    color = mix(vec3(0.019, 0.031, 0.073), electric * 0.29, rim);
    color += electric * (0.79 * ribs + 0.33 * capillaries + 0.18 * crossVeins) * pulse;
    color += vec3(0.38, 0.31, 0.69) * knot * (0.46 + 0.36 * passage);
    color += electric * (0.8 * rim + 0.36 * passage + 0.32 * spot);
    float caustic = band(vWorld.y * 1.46 + sin(vWorld.x * 1.18 + uTime * 0.68) * 1.95, 5.5);
    color += vec3(0.18, 0.83, 0.95) * shafts * (0.10 + caustic * 0.79) * (0.39 + 0.61 * rim);
    alpha = 0.35 + 0.32 * rim + 0.2 * ribs + 0.12 * passage;
  }

  gl_FragColor = vec4(color * attenuation, alpha * smoothstep(0.05, 0.6, attenuation));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
