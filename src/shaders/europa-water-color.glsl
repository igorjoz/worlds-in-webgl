uniform float uLight;
uniform vec3 uAim;

vec3 waterColor(vec3 ray) {
  float upper = smoothstep(-0.58, 0.47, ray.y);
  float side = 1.0 - abs(ray.x * 0.76 - 0.13);
  vec3 abyss = vec3(0.002, 0.006, 0.017);
  vec3 scattering = vec3(0.009, 0.039, 0.074) * upper * side;
  float beam = pow(max(0.0, dot(ray, uAim)), 59.0) * uLight;
  return abyss + scattering + vec3(0.007, 0.020, 0.037) * beam;
}
