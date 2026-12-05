varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vIceCoord;
attribute vec2 aShelfEdges;
varying vec2 vShelfEdges;

void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vIceCoord = uv;
  vShelfEdges = aShelfEdges;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
