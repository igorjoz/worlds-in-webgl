varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vIceCoord;

void main() {
  vec3 fromCamera = vWorld - cameraPosition;
  float distanceToEye = length(fromCamera);
  vec3 ray = fromCamera / distanceToEye;
  vec3 normal = normalize(vNormal);
  // Lathe UVs run along the section from the rear mount to the lens.
  float lens = smoothstep(0.89, 0.91, vIceCoord.y);
  float rim = smoothstep(0.44, 0.56, vIceCoord.y) * (1.0 - smoothstep(0.80, 0.88, vIceCoord.y));
  float face = max(dot(normal, -ray), 0.0);
  float spot = smoothstep(0.933, 0.994, dot(ray, uAim)) * exp(-distanceToEye * 0.032) * uLight;
  vec3 housing = vec3(0.035, 0.048, 0.051) * (0.66 + 0.56 * face + 0.70 * spot) + rim * vec3(0.039, 0.051, 0.048);
  vec3 color = mix(housing, uLampColor * (1.6 + 0.9 * face), lens);
  gl_FragColor = vec4(mix(waterColor(ray), color, exp(-distanceToEye * 0.020)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
