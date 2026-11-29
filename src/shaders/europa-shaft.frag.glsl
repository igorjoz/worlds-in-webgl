uniform vec3 uOrigin;
uniform vec3 uAxis;
uniform vec3 uColor;
uniform float uStrength;
uniform float uLength;
uniform float uRadius;
uniform float uTime;
varying vec3 vWorld;

void main() {
  vec3 view = normalize(vWorld - cameraPosition);
  vec3 offset = cameraPosition - uOrigin;
  float viewAlongShaft = dot(view, uAxis);
  vec3 acrossView = view - uAxis * viewAlongShaft;
  vec3 acrossOrigin = offset - uAxis * dot(offset, uAxis);
  float alignment = max(dot(acrossView, acrossView), 0.025);
  float distanceToShaft = max(0.0, -dot(acrossOrigin, acrossView) / alignment);
  vec3 samplePosition = offset + view * distanceToShaft;
  float along = dot(samplePosition, uAxis);
  float radius = mix(0.6, uRadius, clamp(along / uLength, 0.0, 1.0));
  float radial = length(samplePosition - uAxis * along) / radius;
  float taper = smoothstep(-1.5, 2.5, along) * (1.0 - smoothstep(uLength * 0.58, uLength, along));
  float strands = 0.66 + 0.22 * sin(samplePosition.x * 1.11 + samplePosition.z * 0.52 + uTime * 0.35)
    + 0.12 * sin(samplePosition.x * 2.7 - samplePosition.z * 1.6);
  float density = exp(-radial * radial * 4.8) * (1.0 - smoothstep(0.52, 1.0, radial));
  float fog = exp(-distanceToShaft * 0.016 - max(along, 0.0) * 0.025);
  gl_FragColor = vec4(uColor, uStrength * density * fog * strands * taper);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
