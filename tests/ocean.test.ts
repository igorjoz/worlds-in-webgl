import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera } from 'three';
import { CameraRig } from '../src/camera';
import { CAMERA, MAX_WAVE_HEIGHT, OCEAN, QUALITY, type Quality } from '../src/config';
import { createOceanGeometry } from '../src/geometry';

for (const quality of ['economy', 'standard', 'realistic'] as Quality[]) {
  test(`${quality}: continuous upward-facing ocean with only one outer boundary`, () => {
    const geometry = createOceanGeometry(quality);
    const positions = geometry.getAttribute('position');
    const indices = geometry.index!;
    const { angularSegments, radialSegments } = QUALITY[quality];
    assert.equal(positions.count, 1 + angularSegments * radialSegments);
    const edges = new Map<string, number>();
    for (let i = 0; i < indices.count; i += 3) {
      const triangle = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)];
      const [a, b, c] = triangle;
      const abx = positions.getX(b) - positions.getX(a);
      const abz = positions.getZ(b) - positions.getZ(a);
      const acx = positions.getX(c) - positions.getX(a);
      const acz = positions.getZ(c) - positions.getZ(a);
      assert.ok(abz * acx - abx * acz > 0, 'triangle must face up and have nonzero area');
      for (let edge = 0; edge < 3; edge++) {
        const pair = [triangle[edge], triangle[(edge + 1) % 3]].sort((x, y) => x - y);
        const key = pair.join(',');
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    let boundaryCount = 0;
    const outerStart = 1 + (radialSegments - 1) * angularSegments;
    for (const [key, count] of edges) {
      assert.ok(count === 1 || count === 2, 'no non-manifold edges');
      if (count === 1) {
        boundaryCount++;
        assert.ok(key.split(',').every(index => Number(index) >= outerStart), 'only the outside rim is open');
      }
    }
    assert.equal(boundaryCount, angularSegments);
    assert.ok(Math.abs(Math.hypot(positions.getX(outerStart), positions.getZ(outerStart)) - OCEAN.radius) < 0.01);
    geometry.dispose();
  });
}

test('camera stays above all possible crests for two minutes, including maximum pointer input', () => {
  const camera = new PerspectiveCamera();
  const rig = new CameraRig(camera);
  for (let frame = 0; frame <= 120 * 60; frame++) {
    rig.setPointer(Math.sin(frame), Math.cos(frame));
    rig.update(frame / 60, 1 / 60, true);
    assert.ok(camera.position.y > MAX_WAVE_HEIGHT + 2, 'camera clearance');
  }
  assert.ok(CAMERA.height - CAMERA.bobAmplitude > MAX_WAVE_HEIGHT);
});

test('pausing freezes camera even when the pointer moves', () => {
  const camera = new PerspectiveCamera();
  const rig = new CameraRig(camera);
  rig.update(10, 1 / 60, true);
  const position = camera.position.clone();
  const quaternion = camera.quaternion.clone();
  rig.setPointer(1, -1);
  for (let frame = 0; frame < 60; frame++) rig.update(10, 1 / 60, false);
  assert.ok(camera.position.equals(position));
  assert.ok(camera.quaternion.equals(quaternion));
});
