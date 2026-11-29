varying float vKind;
varying float vGlow;
varying float vSeed;
varying float vPulse;
varying float vBeam;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float radius = length(uv);
  float alpha;
  vec3 color;
  if (vKind < 0.5) {
    alpha = exp(-radius * radius * 35.0) * (1.0 - smoothstep(0.25, 0.5, radius));
    alpha *= (0.2 + 0.37 * vBeam);
    color = vec3(0.20, 0.47, 0.60);
  } else {
    vec2 cap = (uv + vec2(0.0, 0.115)) * vec2(1.17, 2.25);
    float dome = 1.0 - smoothstep(0.215, 0.275, length(cap));
    float rim = exp(-abs(length(cap) - 0.22) * 31.0) * (1.0 - smoothstep(0.03, 0.08, uv.y));
    float ribbon = sin(uv.x * 77.0 + uv.y * 21.0 + vSeed * 19.0 + vPulse);
    float tails = pow(0.5 + 0.5 * ribbon, 6.0) * smoothstep(-0.17, -0.08, uv.y);
    tails *= (1.0 - smoothstep(0.05, 0.38, uv.y)) * (1.0 - smoothstep(0.035, 0.155, abs(uv.x)));
    float halo = exp(-radius * radius * 19.0) * (1.0 - smoothstep(0.28, 0.5, radius));
    alpha = (0.42 * rim + 0.19 * dome + 0.15 * tails + 0.23 * halo) * (0.64 + 0.25 * vPulse + 0.55 * vBeam);
    color = mix(vec3(0.045, 0.78, 0.80), vec3(0.33, 0.54, 0.95), vSeed);
  }
  gl_FragColor = vec4(color, alpha * vGlow);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
