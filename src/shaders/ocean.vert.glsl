uniform float uTime;
uniform vec4 uWaves[4];
uniform float uGravity;
uniform vec2 uFade;

varying vec3 vWorldPosition;
varying vec3 vNormal;
varying vec2 vSurfaceXZ;
#if CASCADES > 0
uniform sampler2D uDisplacement0, uDisplacement1, uDisplacement2;
uniform vec2 uBands[3];
vec3 sampleDisplacement(sampler2D map, vec2 band, vec2 p, float radius) {
  float detail = 1.0 - smoothstep(band.y, band.y * 2.0, radius);
  return texture2D(map, p / band.x).xyz * detail;
}
#endif

// Value and analytical derivative of 1 - smoothstep(start, end, radius).
vec2 envelope(float radius, float start, float end) {
  float t = clamp((radius - start) / (end - start), 0.0, 1.0);
  return vec2(1.0 - t * t * (3.0 - 2.0 * t), -6.0 * t * (1.0 - t) / (end - start));
}

void main() {
  vec2 p = position.xz;
  float radius = length(p);
  vec2 radialDirection = p / max(radius, 0.0001);
  vec3 displaced = position;
  vec3 tangentX = vec3(1.0, 0.0, 0.0);
  vec3 tangentZ = vec3(0.0, 0.0, 1.0);
  vec2 outer = envelope(radius, uFade.x, uFade.y);

#if CASCADES > 0
  displaced += outer.x * sampleDisplacement(uDisplacement0, uBands[0], p, radius);
  displaced += outer.x * sampleDisplacement(uDisplacement1, uBands[1], p, radius);
  #if CASCADES > 2
  displaced += outer.x * sampleDisplacement(uDisplacement2, uBands[2], p, radius);
  #endif
#else
  for (int i = 0; i < 4; i++) {
    vec4 wave = uWaves[i];
    vec2 d = normalize(wave.xy);
    float k = 6.28318530718 / wave.w;
    float speed = sqrt(uGravity / k);
    float phase = k * (dot(d, p) - speed * uTime);
    float amplitude = wave.z / k;
    // Remove short waves in the distance before the mesh becomes too coarse to resolve them.
    float detailStart = i == 0 ? 1500.0 : (i == 1 ? 180.0 : (i == 2 ? 45.0 : 18.0));
    vec2 detail = envelope(radius, detailStart, detailStart * 3.0);
    float attenuation = outer.x * detail.x;
    vec2 gradient = (outer.y * detail.x + outer.x * detail.y) * radialDirection;
    vec3 offset = amplitude * vec3(d.x * cos(phase), sin(phase), d.y * cos(phase));
    vec3 derivative = amplitude * vec3(-d.x * sin(phase), cos(phase), -d.y * sin(phase));
    displaced += attenuation * offset;
    tangentX += gradient.x * offset + attenuation * derivative * k * d.x;
    tangentZ += gradient.y * offset + attenuation * derivative * k * d.y;
  }

#endif
  vSurfaceXZ = p;
  vNormal = normalize(cross(tangentZ, tangentX));
  vWorldPosition = (modelMatrix * vec4(displaced, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPosition, 1.0);
}
