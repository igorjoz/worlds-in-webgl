uniform vec3 uLampOrigin;
uniform vec3 uLampAxis;
uniform vec3 uLampColor;
uniform float uLampAperture;
uniform float uLampLensRadius;

float lampRadius(float along) {
  return uLampLensRadius + max(along, 0.0) * uLampAperture;
}

float lampProfile(float radial) {
  return exp(-radial * radial * 2.8) * (1.0 - smoothstep(0.65, 1.0, radial));
}
