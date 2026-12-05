uniform float uDetail;
uniform highp sampler3D uIceNoise;
uniform vec3 uCreaturePosition;
uniform float uCreatureGlow;
uniform float uSpotStrength;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vIceCoord;
varying vec2 vShelfEdges;

float iceNoise(vec3 p) {
  vec3 cell = floor(p);
  vec3 offset = p - cell;
  vec3 smoothOffset = offset * offset * (3.0 - 2.0 * offset);
  return texture(uIceNoise, (cell + smoothOffset + 0.5) / 32.0).r;
}

void fracture(vec2 start, vec2 end, float width, float warp, inout vec2 masks) {
  vec2 axis = end - start;
  float span = length(axis);
  vec2 direction = axis / span;
  vec2 offset = vIceCoord - start;
  float along = dot(offset, direction);
  float taper = smoothstep(0.0, 0.13, along / span) * (1.0 - smoothstep(0.70, 1.0, along / span));
  float bend = (sin(along * 0.53) * 0.31 + warp) * taper;
  float across = dot(offset, vec2(-direction.y, direction.x)) + bend;
  float distanceToFault = abs(across);
  float edge = width * (0.43 + 0.57 * taper) * (0.84 + 0.16 * sin(along * 1.7));
  float aa = max(fwidth(across), 0.025);
  float core = 1.0 - smoothstep(edge * 0.14, edge * 0.34 + aa, distanceToFault);
  float lip = 1.0 - smoothstep(edge * 0.25, edge * 2.6 + aa, abs(across - edge * 0.39));
  // Fade subpixel faults instead of turning them into wide, bright lines.
  float coverage = taper * min(1.0, edge / aa);
  masks = max(masks, vec2(core, lip) * coverage);
}

vec3 reliefNormal(vec3 normal, float height) {
  vec3 dx = dFdx(vWorld);
  vec3 dy = dFdy(vWorld);
  vec3 acrossX = cross(dy, normal);
  vec3 acrossY = cross(normal, dx);
  float area = dot(dx, acrossX);
  vec3 slope = sign(area) * (dFdx(height) * acrossX + dFdy(height) * acrossY);
  return normalize(max(abs(area), 0.000001) * normal - slope);
}

vec3 lightOnIce(vec3 normal, vec3 incoming, vec3 toEye, vec3 ice, float roughness, float clear) {
  float facing = dot(normal, incoming);
  float diffuse = max(facing, 0.0);
  vec3 halfway = normalize(incoming + toEye);
  float highlight = pow(max(dot(normal, halfway), 0.0), mix(50.0, 9.0, roughness));
  float sheen = highlight * smoothstep(0.0, 0.30, facing) * mix(0.20, 0.045, roughness);
  // Approximate light scattered past the surface of clearer, thinner ice.
  float scatter = smoothstep(-0.45, 0.70, facing) * clear;
  return ice * (0.78 * diffuse + 0.19 * scatter) + sheen * vec3(0.82, 0.94, 1.0);
}

void main() {
  vec3 fromCamera = vWorld - cameraPosition;
  float distanceToEye = length(fromCamera);
  vec3 ray = fromCamera / distanceToEye;
  vec3 baseNormal = normalize(vNormal);
  vec3 normal = faceforward(baseNormal, ray, baseNormal);

  float cloud = iceNoise(vWorld * 0.19);
  float fold = iceNoise(vWorld * 0.43 + vec3(9.0, 13.0, 7.0));
  float stratum = dot(vWorld, vec3(0.23, 1.0, -0.17)) + 1.6 * cloud + 0.32 * fold;
  vec3 beds = vec3(vWorld.x * 0.18, stratum * 1.44, vWorld.z * 0.17);
  float layer = iceNoise(beds);
  float mediumFade = 1.0 - smoothstep(22.0, 69.0, distanceToEye);
  float grain = 0.5;
  float crystal = 0.5;
  if (uDetail >= 1.0 && distanceToEye < 69.0) {
    grain += (iceNoise(vWorld * 1.85 + 7.0) - 0.5) * mediumFade;
  }
  if (uDetail >= 2.0 && distanceToEye < 31.0) {
    crystal += (iceNoise(vWorld * 4.1 + 11.0) - 0.5) * (1.0 - smoothstep(10.0, 31.0, distanceToEye));
  }

  vec2 faults = vec2(0.0);
  float warp = (cloud - 0.5) * 1.5 + (fold - 0.5) * 0.55;
  fracture(vec2(38.0, 19.0), vec2(19.0, -35.0), 0.21, warp, faults);
  fracture(vec2(30.0, -5.0), vec2(47.0, -24.0), 0.12, warp, faults);
  fracture(vec2(19.0, -19.0), vec2(-22.0, -46.0), 0.19, warp, faults);
  fracture(vec2(1.0, -31.0), vec2(4.0, -13.0), 0.11, warp, faults);
  fracture(vec2(-17.0, -4.0), vec2(-39.0, -68.0), 0.18, warp, faults);
  fracture(vec2(-26.0, -30.0), vec2(-44.0, -18.0), 0.10, warp, faults);

  float frost = smoothstep(0.29, 0.71, 0.40 * cloud + 0.21 * fold + 0.25 * layer + 0.14 * grain);
  float inclusions = smoothstep(0.60, 0.78, grain) * smoothstep(0.21, 0.67, cloud);
  frost = clamp(frost * (0.76 + grain * 0.26) + 0.29 * inclusions + 0.22 * vShelfEdges.x + 0.28 * faults.y, 0.0, 1.0);
  float relief = fold * 0.48 + layer * 0.23 + grain * 0.15 + crystal * 0.073;
  relief -= faults.x * 0.057;
  normal = reliefNormal(normal, relief);
  float grazing = 1.0 - max(dot(normal, -ray), 0.0);
  float clear = (1.0 - frost) * (0.35 + 0.42 * grazing + 0.55 * vShelfEdges.x);
  vec3 ice = mix(vec3(0.11, 0.32, 0.46), vec3(0.68, 0.77, 0.78), frost);
  float roughness = clamp(0.15 + 0.61 * frost + 0.19 * grain, 0.0, 1.0);
  float ambient = 0.36 + 0.85 * max(dot(normal, vec3(0.41, -0.76, 0.50)), 0.0);
  float hollow = mix(0.62, 1.22, fold) * (1.0 - 0.31 * vShelfEdges.y);
  vec3 color = ice * vec3(0.075, 0.102, 0.133) * hollow * ambient;
  color += vec3(0.014, 0.037, 0.052) * clear * mix(grazing * grazing, 0.68, layer);

  vec3 toLamp = uLampOrigin - vWorld;
  float lampDistance = max(length(toLamp), 0.01);
  vec3 lampDirection = toLamp / lampDistance;
  float alongLamp = dot(-toLamp, uLampAxis);
  vec3 outsideAxis = -toLamp - uLampAxis * alongLamp;
  float radial = length(outsideAxis) / lampRadius(alongLamp);
  float cone = step(0.0, alongLamp) * lampProfile(radial);
  float lampLight = (3.3 * cone + 0.61) * exp(-lampDistance * 0.031) / (1.0 + 0.010 * lampDistance * lampDistance);
  color += uLampColor * lampLight * lightOnIce(normal, lampDirection, -ray, ice, roughness, clear);

  float viewAim = dot(ray, uAim);
  float spot = 0.20 * smoothstep(0.71, 0.92, viewAim) + 0.80 * smoothstep(0.94, 0.994, viewAim);
  spot *= exp(-distanceToEye * 0.036) * uLight * uSpotStrength;
  color += vec3(0.55, 0.70, 0.79) * spot * lightOnIce(normal, -ray, -ray, ice, roughness, clear);
  vec3 toCreature = uCreaturePosition - vWorld;
  float creatureDistance = max(length(toCreature), 0.01);
  float creatureIncidence = max(dot(normal, toCreature / creatureDistance), 0.0);
  float spill = exp(-creatureDistance * 0.16) * creatureIncidence * uCreatureGlow;
  color += vec3(0.16, 0.10, 0.39) * spill * ice;
  color *= 1.0 - 0.22 * faults.x;

  vec3 visibility = exp(-distanceToEye * vec3(0.034, 0.024, 0.020));
  gl_FragColor = vec4(mix(waterColor(ray), color, visibility), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
