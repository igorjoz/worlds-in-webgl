import { BufferGeometry, Float32BufferAttribute } from 'three';
import { OCEAN, QUALITY, type Quality } from './config';

/** Shared rings have identical vertex counts: there are no T-junctions between density levels. */
export function createOceanGeometry(quality: Quality) {
  const { angularSegments: angles, radialSegments: rings } = QUALITY[quality];
  const positions: number[] = [0, 0, 0];
  const indices: number[] = [];
  const radialScale = 2;
  for (let ring = 1; ring <= rings; ring++) {
    const radius = radialScale * Math.expm1((ring / rings) * Math.log1p(OCEAN.radius / radialScale));
    for (let angle = 0; angle < angles; angle++) {
      const theta = (angle / angles) * Math.PI * 2;
      positions.push(Math.cos(theta) * radius, 0, Math.sin(theta) * radius);
    }
  }
  for (let angle = 0; angle < angles; angle++) {
    const next = (angle + 1) % angles;
    indices.push(0, 1 + next, 1 + angle);
  }
  for (let ring = 0; ring < rings - 1; ring++) {
    const inner = 1 + ring * angles;
    const outer = inner + angles;
    for (let angle = 0; angle < angles; angle++) {
      const next = (angle + 1) % angles;
      indices.push(inner + angle, inner + next, outer + angle);
      indices.push(inner + next, outer + next, outer + angle);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

