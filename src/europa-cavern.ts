import {
  BufferGeometry, Data3DTexture, Float32BufferAttribute, LinearFilter,
  MathUtils, RedFormat, RepeatWrapping, Vector2, Vector3,
} from 'three';

const { smoothstep } = MathUtils;
const halfPi = Math.PI / 2;

// The inward face of each shelf rises gently and ends at a steeper fracture.
const shelves = [
  { angle: 2.67, z: 8, width: 0.51, length: 22, depth: 5.3, tilt: -0.013 },
  { angle: 3.03, z: 1, width: 0.39, length: 27, depth: 3.8, tilt: 0.019 },
  { angle: 0.28, z: -6, width: 0.40, length: 24, depth: 4.1, tilt: -0.015 },
  { angle: 2.18, z: -29, width: 0.62, length: 29, depth: 3.9, tilt: 0.018 },
  { angle: 1.65, z: -47, width: 0.43, length: 23, depth: 4.9, tilt: -0.008 },
  { angle: 0.79, z: -53, width: 0.56, length: 32, depth: 3.3, tilt: 0.017 },
  { angle: 2.78, z: -73, width: 0.44, length: 25, depth: 4.5, tilt: -0.014 },
];

function cavernPoint(angle: number, z: number, target: Vector3, shelfEdges?: Vector2) {
  const mouth = Math.exp(-((z - 12) ** 2) / 195);
  const end = smoothstep(-z, 88, 121);
  let relief =
    1.6 * Math.sin(angle * 3.3 - z * 0.13) +
    0.93 * Math.sin(angle * 7.5 + z * 0.17) +
    0.38 * Math.sin(angle * 17.0 - z * 0.25);

  let lip = 0;
  let cleft = 0;
  for (const shelf of shelves) {
    const along = z - shelf.z;
    const across = (angle - shelf.angle - along * shelf.tilt - 0.07 * Math.sin(along * 0.24)) / shelf.width;
    const face = smoothstep(across, -1, 0.13) * (1 - smoothstep(across, 0.40, 0.72));
    const ledge = smoothstep(across, -0.67, -0.23) * (1 - smoothstep(across, 0.09, 0.33));
    const ends = 1 - smoothstep(Math.abs(along), shelf.length * 0.28, shelf.length);
    relief -= shelf.depth * (0.66 * face + 0.58 * ledge) * ends;
    lip = Math.max(lip, ends * (1 - smoothstep(Math.abs(across - 0.26), 0.06, 0.37)));
    cleft = Math.max(cleft, ends * (1 - smoothstep(Math.abs(across - 0.68), 0.05, 0.31)));
  }
  shelfEdges?.set(lip, cleft);

  const width = (29 - 13 * mouth + relief) * (1 - 0.92 * end);
  const height = (32 - 15 * mouth + relief * 1.26) * (1 - 0.92 * end);
  return target.set(
    Math.cos(angle) * width + 3.7 * Math.sin(z * 0.07),
    -8 + Math.sin(angle) * height + 2.6 * Math.cos(z * 0.12),
    z,
  );
}

export function createCavernGeometry(segments: number) {
  const positions: number[] = [];
  const coordinates: number[] = [];
  const edges: number[] = [];
  const indices: number[] = [];
  const point = new Vector3();
  const shelfEdges = new Vector2();
  const lengthSegments = segments * 2;
  for (let step = 0; step <= lengthSegments; step++) {
    const z = 20 - (step / lengthSegments) * 142;
    for (let cross = 0; cross <= segments; cross++) {
      const angle = -0.42 + (cross / segments) * (Math.PI + 0.84);
      cavernPoint(angle, z, point, shelfEdges);
      positions.push(point.x, point.y, point.z);
      coordinates.push((angle - halfPi) * 24, z);
      edges.push(shelfEdges.x, shelfEdges.y);
      if (step < lengthSegments && cross < segments) {
        const index = step * (segments + 1) + cross;
        const next = index + segments + 1;
        indices.push(index, next, index + 1, index + 1, next, next + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(coordinates, 2));
  geometry.setAttribute('aShelfEdges', new Float32BufferAttribute(edges, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function probeMountPosition() {
  return cavernPoint(1.60, -43, new Vector3());
}

export function createIceNoise() {
  const size = 32;
  const values = new Uint8Array(size ** 3);
  let seed = 14083;
  for (let index = 0; index < values.length; index++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    values[index] = seed >>> 24;
  }
  const texture = new Data3DTexture(values, size, size, size);
  texture.format = RedFormat;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.wrapR = RepeatWrapping;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
