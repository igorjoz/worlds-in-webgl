uniform float uTime;
uniform samplerCube uEnvironment;
uniform sampler2D uMicro;
uniform vec3 uSunDirection;
varying vec3 vWorldPosition;
varying vec3 vNormal;
varying vec2 vSurfaceXZ;
#if CASCADES > 0
uniform sampler2D uNormal0, uNormal1, uNormal2;
uniform vec2 uBands[3];
vec3 slopeAndFoam(sampler2D map, vec2 band, vec2 p, float distanceToEye) {
  vec4 sampleValue = texture2D(map, p / band.x);
  float detail = 1.0 - smoothstep(band.y, band.y * 2.0, distanceToEye);
  return vec3(sampleValue.xz / max(sampleValue.y, 0.2), sampleValue.a) * detail;
}
#endif
#include <common>
void main() {
  vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
  float distanceToEye = length(cameraPosition - vWorldPosition);
  vec2 p = vSurfaceXZ;
  vec3 normal = normalize(vNormal);
  float foam = 0.0;
#if CASCADES > 0
  vec3 slope = slopeAndFoam(uNormal0, uBands[0], p, distanceToEye)
             + slopeAndFoam(uNormal1, uBands[1], p, distanceToEye);
  #if CASCADES > 2
  slope += slopeAndFoam(uNormal2, uBands[2], p, distanceToEye);
  #endif
  normal = normalize(vec3(slope.x, 1.0, slope.y));
  foam = clamp(slope.z, 0.0, 1.0);
#endif
  // Two independently advected, mipmapped scales break up regular highlight bands.
  vec3 microA = texture2D(uMicro, p * 0.19 + vec2(uTime * 0.012, uTime * -0.008)).rgb;
  vec3 microB = texture2D(uMicro, mat2(0.8, -0.6, 0.6, 0.8) * p * 0.47 + vec2(-uTime * 0.019, uTime * 0.007)).rgb;
  float microFade = 1.0 - smoothstep(30.0, 220.0, distanceToEye);
  vec2 ripple = ((microA.rg - 0.5) * 0.16 + (microB.rg - 0.5) * 0.08) * microFade;
  normal = normalize(normal + vec3(ripple.x, 0.0, ripple.y));
  float facing = max(dot(normal, viewDirection), 0.001);
  float fresnel = 0.0204 + 0.9796 * pow(1.0 - facing, 5.0);
  vec3 reflected = reflect(-viewDirection, normal);
  float occlusion = smoothstep(-0.18, 0.06, reflected.y);
  reflected.y = max(reflected.y, 0.003);
  float variance = min(0.16, dot(fwidth(normal), fwidth(normal)) * 2.0);
  float roughness = clamp(0.13 + (microA.b - 0.5) * 0.04 + variance + smoothstep(120.0, 1600.0, distanceToEye) * 0.13, 0.08, 0.38);
  vec3 skyReflection = textureCube(uEnvironment, normalize(reflected), roughness * 5.0).rgb;
  float reflectionLuminance = dot(skyReflection, vec3(0.2126, 0.7152, 0.0722));
  skyReflection = mix(vec3(reflectionLuminance), skyReflection, 0.76);
  vec3 water = vec3(0.009, 0.050, 0.066);
  float crestLight = smoothstep(-0.6, 1.8, vWorldPosition.y) * pow(1.0 - facing, 2.0);
  water += vec3(0.006, 0.027, 0.024) * crestLight;
  vec3 color = mix(water, skyReflection * mix(0.42, 0.88, occlusion), fresnel);

  // GGX sun reflection with variance filtering: no enormous white ribbons.
  vec3 halfVector = normalize(uSunDirection + viewDirection);
  float NoH = max(dot(normal, halfVector), 0.0);
  float NoL = max(dot(normal, uSunDirection), 0.0);
  float VoH = max(dot(viewDirection, halfVector), 0.0);
  float alpha2 = pow(roughness, 4.0);
  float denominator = NoH * NoH * (alpha2 - 1.0) + 1.0;
  float distribution = alpha2 / max(3.14159265 * denominator * denominator, 0.000001);
  float k = roughness * roughness * 0.5;
  float visibility = 1.0 / max((facing * (1.0-k)+k) * (NoL * (1.0-k)+k), 0.001);
  float sunFresnel = 0.0204 + 0.9796 * pow(1.0 - VoH, 5.0);
  color += vec3(1.0, 0.72, 0.43) * min(8.0, distribution * visibility * sunFresnel * NoL * 0.85);

  // Persistent crest foam, broken up at two scales rather than painted stripes.
  float foamPattern = smoothstep(0.30, 0.75, microA.b * 0.6 + microB.b * 0.4);
  float foamAmount = foam * foamPattern * (1.0 - smoothstep(90.0, 350.0, distanceToEye)) * 0.65;
  color = mix(color, vec3(0.56, 0.63, 0.61), foamAmount);
  vec3 horizonDirection = normalize(vec3(-viewDirection.x, 0.008, -viewDirection.z));
  vec3 haze = textureCube(uEnvironment, horizonDirection, 2.0).rgb * vec3(0.84, 0.85, 0.87);
  float fog = 1.0 - exp(-pow(distanceToEye / 4600.0, 1.2));
  // Atmospheric perspective also suppresses subpixel detail at the horizon.
  fog = max(fog, (1.0 - smoothstep(0.0, 0.025, max(viewDirection.y, 0.0))) * 0.72);
  color = mix(color, haze, fog);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
