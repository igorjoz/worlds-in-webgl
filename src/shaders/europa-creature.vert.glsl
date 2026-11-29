uniform float uTime;
uniform float uRibbon;
attribute float aFin;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 p = position;
  if (uRibbon > 0.5) {
    float distanceFromBody = smoothstep(0.0, 0.9, uv.x);
    float wave = sin(uv.x * 11.0 - uTime * 1.55 + aFin * 1.7);
    p.y += distanceFromBody * 1.52 * wave;
    p.z += distanceFromBody * 1.92 * sin(uv.x * 9.0 - uTime * 1.1 + aFin * 1.13);
  } else {
    float breath = 1.0 + 0.052 * sin(uTime * 1.14 - uv.x * 3.6);
    p.yz *= breath;
    p.y += 0.31 * sin(uv.x * 5.3 - uTime * 0.82);
  }
  vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
