varying vec3 vWorld;

void main() {
  vec3 ray = normalize(vWorld - cameraPosition);
  gl_FragColor = vec4(waterColor(ray), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
