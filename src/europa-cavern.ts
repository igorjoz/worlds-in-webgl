import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const pi = Math.PI;

function archShell(segments: number) {
  const positions: number[] = [];
  const indices: number[] = [];
  const lengthSegments = segments * 2;
  for (let step = 0; step <= lengthSegments; step++) {
    const distance = step / lengthSegments;
    const z = 20 - distance * 130;
    const mouth = Math.exp(-((z - 12) ** 2) / 195);
    const rib =
      1.8 * Math.cos(z * 0.39 + 0.4) ** 8 +
      2.7 * Math.cos(z * 0.18 + 1.2) ** 12;
    for (let cross = 0; cross <= segments; cross++) {
      const angle = -0.34 + (cross / segments) * (pi + 0.68);
      const ridge = 1.15 * Math.sin(7 * angle + z * 0.41) + 0.62 * Math.sin(14 * angle - z * 0.62);
      const folds = 1.8 * Math.sin(3.7 * angle - z * 0.16) + ridge - rib;
      const x = Math.cos(angle) * (29 - mouth * 13 + folds) + 3.7 * Math.sin(z * 0.07);
      const y = -8 + Math.sin(angle) * (32 - mouth * 15 + folds * 1.33) + Math.cos(z * 0.12) * 3;
      positions.push(x, y, z);
      if (step < lengthSegments && cross < segments) {
        const index = step * (segments + 1) + cross;
        const next = index + segments + 1;
        indices.push(index, next, index + 1, index + 1, next, next + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const shell = geometry.toNonIndexed();
  geometry.dispose();
  return shell;
}

function iceMass(center: Vector3, scale: Vector3, tilt: number, detail: number, phase: number) {
  const geometry = new IcosahedronGeometry(1, detail);
  const points = geometry.getAttribute('position');
  for (let index = 0; index < points.count; index++) {
    const x = points.getX(index), y = points.getY(index), z = points.getZ(index);
    const ridge = 1 + 0.17 * Math.sin(x * 9 + y * 7 + phase) * Math.cos(z * 9 - y * 4) +
      0.075 * Math.cos(y * 20 + z * 12 + phase);
    points.setXYZ(index, x * ridge, y * ridge, z * ridge);
  }
  geometry.scale(scale.x, scale.y, scale.z);
  geometry.rotateZ(tilt);
  geometry.translate(center.x, center.y, center.z);
  geometry.computeVertexNormals();
  return geometry;
}

export function createCavernGeometry(segments: number, detail: number) {
  const rocks = [
    // The left lip slides past the viewer in the opening move.
    iceMass(new Vector3(-14.8, 5.7, 4), new Vector3(7.3, 15, 8), 0.38, detail + 2, 1),
    iceMass(new Vector3(17, 10.5, 6), new Vector3(8, 10, 11), -0.35, detail, 3),
    iceMass(new Vector3(-20, 21, -27), new Vector3(5.4, 21, 8), -0.24, detail, 2),
    iceMass(new Vector3(19, 19, -52), new Vector3(4, 22, 7), 0.41, detail, 5),
    iceMass(new Vector3(-24, 5, -65), new Vector3(7, 27, 10), -0.24, detail, 4),
    iceMass(new Vector3(12, -20, -74), new Vector3(15, 18, 12), 0.27, detail, 6),
    iceMass(new Vector3(-15, -20, -88), new Vector3(17, 23, 15), -0.2, detail, 9),
    iceMass(new Vector3(0, 7, -109), new Vector3(40, 35, 9), -0.1, detail, 8),
  ];
  const pieces = [archShell(segments), ...rocks];
  for (const piece of pieces) piece.deleteAttribute('uv');
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return geometry;
}
