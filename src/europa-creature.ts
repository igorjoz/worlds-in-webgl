import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, ShaderMaterial, Vector3,
} from 'three';
import creatureVertex from './shaders/europa-creature.vert.glsl?raw';
import creatureFragment from './shaders/europa-creature.frag.glsl?raw';

export interface CreatureDetail {
  bodySegments: number;
  bodyRings: number;
  ribbonSegments: number;
}

function membrane(
  length: number,
  width: number,
  pointAt: (u: number, v: number) => readonly [number, number, number],
  fin = 0,
) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [], fins: number[] = [];
  for (let i = 0; i <= length; i++) {
    const u = i / length;
    for (let j = 0; j <= width; j++) {
      const v = j / width;
      positions.push(...pointAt(u, v));
      uv.push(u, v);
      fins.push(fin);
      if (i < length && j < width) {
        const a = i * (width + 1) + j, b = a + width + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aFin', new Float32BufferAttribute(fins, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function mantle(detail: CreatureDetail) {
  return membrane(detail.bodySegments, detail.bodyRings, (u, v) => {
    const theta = v * 2 * Math.PI;
    const profile = Math.max(0.014, Math.sin(Math.PI * u)) ** 0.52 * (1.24 - u * 0.7);
    const lobes = 1 + 0.128 * Math.cos(5 * theta + u * 4) + 0.057 * Math.sin(9 * theta + 3 * u);
    const collar = Math.exp(-((u - 0.24) ** 2) * 17) * Math.cos(2 * theta + 0.65);
    return [
      -10 + 15.7 * u + collar * 0.84,
      profile * (lobes + collar * 0.15) * Math.cos(theta) * 5.2 + 1.28 * Math.sin(u * 3.4),
      profile * lobes * Math.sin(theta) * 4.5 + 0.67 * Math.sin(u * 4.1),
    ];
  });
}

function ribbon(index: number, detail: CreatureDetail) {
  const theta = (index / 6) * Math.PI * 2;
  const breadth = [1.23, 0.83, 1.03, 1.39, 1.14, 0.84][index];
  const length = [18.7, 20.4, 16.7, 19.9, 17.2, 15.5][index];
  return membrane(detail.ribbonSegments, 5, (u, v) => {
    const fanned = 1.15 + 3.8 * Math.sin(u * 1.62);
    const taper = breadth * (1 - u * 0.81) * (0.24 + 1.26 * Math.sin(Math.PI * u) ** 0.56);
    const twist = theta + 3.9 * u;
    const edge = (v - 0.5) * taper * 2;
    return [
      3.5 + u * length,
      Math.cos(theta) * fanned - 3.1 * u + Math.sin(u * 5.7 + theta) * u * 1.9 + Math.cos(twist) * edge,
      Math.sin(theta) * fanned + Math.cos(u * 4.8 + theta) * u * 1.8 + Math.sin(twist) * edge,
    ];
  }, index);
}

export function createCreature(
  initialDetail: CreatureDetail,
  aim: { value: Vector3 },
  light: { value: number },
  time: { value: number },
) {
  const group = new Group();
  const pulse = { value: -0.24 };
  function material(ribbon: boolean) {
    return new ShaderMaterial({
      vertexShader: creatureVertex, fragmentShader: creatureFragment,
      transparent: true, side: DoubleSide, depthWrite: false, forceSinglePass: true,
      uniforms: { uAim: aim, uLight: light, uTime: time, uPulse: pulse, uRibbon: { value: Number(ribbon) } },
    });
  }
  const bodyMaterial = material(false);
  const ribbonMaterial = material(true);
  const body = new Mesh(mantle(initialDetail), bodyMaterial);
  const ribbons = Array.from({ length: 6 }, (_, index) => new Mesh(ribbon(index, initialDetail), ribbonMaterial));
  for (const mesh of ribbons) mesh.renderOrder = 3;
  body.renderOrder = 4;
  group.add(...ribbons, body);

  return {
    group,
    pulse,
    setDetail(detail: CreatureDetail) {
      body.geometry.dispose();
      body.geometry = mantle(detail);
      ribbons.forEach((mesh, index) => {
        mesh.geometry.dispose();
        mesh.geometry = ribbon(index, detail);
      });
    },
    dispose() {
      body.geometry.dispose();
      for (const mesh of ribbons) mesh.geometry.dispose();
      bodyMaterial.dispose();
      ribbonMaterial.dispose();
    },
  };
}
