uniform float uLength;
varying vec3 vWorld;

void main() {
  vec3 view = normalize(vWorld - cameraPosition);
  vec3 offset = cameraPosition - uLampOrigin;
  float alignment = dot(view, uLampAxis);
  vec3 acrossView = view - uLampAxis * alignment;
  vec3 acrossOrigin = offset - uLampAxis * dot(offset, uLampAxis);
  float sampleDistance = max(0.0, -dot(acrossOrigin, acrossView) / max(dot(acrossView, acrossView), 0.04));
  vec3 samplePosition = offset + view * sampleDistance;
  float along = dot(samplePosition, uLampAxis);
  float radius = lampRadius(along);
  float radial = length(samplePosition - uLampAxis * along) / radius;
  float taper = smoothstep(0.0, 2.0, along) * (1.0 - smoothstep(uLength * 0.56, uLength, along));
  float visibility = exp(-sampleDistance * 0.019 - max(along, 0.0) * 0.027);
  float strength = 0.45 * taper * lampProfile(radial) * visibility;
  gl_FragColor = vec4(uLampColor, strength);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
